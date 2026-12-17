import { v7 as uuid } from 'uuid';
import { env } from '../../config/env.js';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../shared/errors/index.js';
import {
    createAccessToken,
    generateSecureToken,
    hashPassword,
    hashToken,
    verifyPassword,
} from '../../shared/utils/crypto.js';
import { AuthRepository } from './repository.js';
import { SessionRepository } from './session.repository.js';
import {
    AuthResult,
    ClientMeta,
    IAuthRepository,
    ISessionRepository,
    LoginDTO,
    RefreshResult,
    RegisterDTO,
    SanitizedUser,
} from './types.js';

/**
 * Equalizes login timing for unknown emails. Without this, "user not found"
 * returns before any password hash is computed and leaks which emails exist.
 */
let dummyHashPromise: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
    dummyHashPromise ??= hashPassword(generateSecureToken(16));
    return dummyHashPromise;
}

/**
 * Two tabs refreshing at the same instant are a benign race, not token theft.
 * A CAS loser older than this window is treated as suspicious.
 */
const CONCURRENT_REFRESH_GRACE_MS = 10_000;

export class AuthService {
    private authRepository: IAuthRepository;
    private sessionRepository: ISessionRepository;

    constructor(
        authRepository: IAuthRepository = new AuthRepository(),
        sessionRepository: ISessionRepository = new SessionRepository(),
    ) {
        this.authRepository = authRepository;
        this.sessionRepository = sessionRepository;
    }

    private sanitizeUser(user: {
        id: string;
        name: string;
        email: string;
        role: 'educator' | 'admin';
        createdAt: Date;
        updatedAt: Date;
    }): SanitizedUser {
        const { id, name, email, role, createdAt, updatedAt } = user;
        return { id, name, email, role, createdAt, updatedAt };
    }

    /**
     * Registers a new educator account, creates an active session, and returns access/refresh tokens.
     */
    async register(data: RegisterDTO, clientMeta: ClientMeta = {}): Promise<AuthResult> {
        const exists = await this.authRepository.existsByEmail(data.email);
        if (exists) {
            throw new ConflictError('An account with this email address already exists');
        }

        const passwordHash = await hashPassword(data.password);
        const userId = uuid();

        // `existsByEmail` above is only a fast path; the unique index is the
        // real guarantee. Convert a concurrent-create violation into the same
        // 409 the caller expects instead of leaking a 500.
        const user = await this.authRepository
            .create({
                id: userId,
                name: data.name,
                email: data.email,
                passwordHash,
                role: 'educator',
            })
            .catch((error: unknown) => {
                if ((error as { code?: string }).code === '23505') {
                    throw new ConflictError(
                        'An account with this email address already exists',
                    );
                }
                throw error;
            });

        const rawRefreshToken = generateSecureToken(32);
        const refreshTokenHash = hashToken(rawRefreshToken);
        const expiresAt = new Date(
            Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
        );

        await this.sessionRepository.create({
            id: uuid(),
            userId: user.id,
            refreshTokenHash,
            userAgent: clientMeta.userAgent,
            ipAddress: clientMeta.ipAddress,
            expiresAt,
        });

        const accessToken = await createAccessToken({
            sub: user.id,
            email: user.email,
            role: user.role,
        });

        return {
            user: this.sanitizeUser(user),
            accessToken,
            refreshToken: rawRefreshToken,
        };
    }

    /**
     * Authenticates an educator by email and password, creates a session, and returns tokens.
     */
    async login(data: LoginDTO, clientMeta: ClientMeta = {}): Promise<AuthResult> {
        const user = await this.authRepository.findByEmail(data.email);

        // Always run a hash comparison — even for an unknown email — so the
        // response time does not distinguish "no account" from "wrong password".
        const storedHash = user?.passwordHash ?? (await getDummyHash());
        const isValidPassword = await verifyPassword(data.password, storedHash);

        if (!user || !isValidPassword) {
            throw new UnauthorizedError('Invalid email or password');
        }

        // Opportunistic cleanup; no scheduler is required for the MVP.
        await this.sessionRepository.deleteExpired();

        const rawRefreshToken = generateSecureToken(32);
        const refreshTokenHash = hashToken(rawRefreshToken);
        const expiresAt = new Date(
            Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
        );

        await this.sessionRepository.create({
            id: uuid(),
            userId: user.id,
            refreshTokenHash,
            userAgent: clientMeta.userAgent,
            ipAddress: clientMeta.ipAddress,
            expiresAt,
        });

        const accessToken = await createAccessToken({
            sub: user.id,
            email: user.email,
            role: user.role,
        });

        return {
            user: this.sanitizeUser(user),
            accessToken,
            refreshToken: rawRefreshToken,
        };
    }

    /**
     * Validates an existing refresh token, rotates it with a new one, and generates a new access token.
     */
    async refresh(rawRefreshToken: string, _clientMeta: ClientMeta = {}): Promise<RefreshResult> {
        if (!rawRefreshToken) {
            throw new UnauthorizedError('Refresh token is required');
        }

        const tokenHash = hashToken(rawRefreshToken);
        const session = await this.sessionRepository.findValidByTokenHash(tokenHash);

        if (!session) {
            throw new UnauthorizedError('Session is invalid or has expired. Please log in again.');
        }

        const user = await this.authRepository.findById(session.userId);
        if (!user) {
            await this.sessionRepository.revoke(session.id);
            throw new UnauthorizedError('User account not found');
        }

        // Rotate refresh token
        const newRawRefreshToken = generateSecureToken(32);
        const newRefreshTokenHash = hashToken(newRawRefreshToken);
        const newExpiresAt = new Date(
            Date.now() + env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
        );

        // Compare-and-swap: only the request that still holds the current
        // token may rotate it. Without this, two concurrent refreshes both
        // succeed and one client is silently left with a dead token.
        const rotated = await this.sessionRepository.rotateTokenHash(
            session.id,
            tokenHash,
            newRefreshTokenHash,
            newExpiresAt,
        );

        if (!rotated) {
            // The token was rotated between our read and write. A near-
            // simultaneous refresh from another tab is a benign race; a stale
            // CAS loser is treated as a theft signal, so revoke the user's
            // other sessions.
            const current = await this.sessionRepository.findById(session.id);
            const rotatedRecently =
                current?.updatedAt != null &&
                Date.now() - current.updatedAt.getTime() < CONCURRENT_REFRESH_GRACE_MS;

            if (!rotatedRecently) {
                await this.sessionRepository.revokeAllByUserId(session.userId);
            }

            throw new UnauthorizedError(
                'Session is invalid or has expired. Please log in again.',
            );
        }

        const accessToken = await createAccessToken({
            sub: user.id,
            email: user.email,
            role: user.role,
        });

        return {
            accessToken,
            refreshToken: newRawRefreshToken,
        };
    }

    /**
     * Revokes the current session by refresh token.
     */
    async logout(rawRefreshToken?: string): Promise<void> {
        if (!rawRefreshToken) {
            return;
        }

        const tokenHash = hashToken(rawRefreshToken);
        const session = await this.sessionRepository.findByTokenHash(tokenHash);

        if (session) {
            await this.sessionRepository.revoke(session.id);
        }
    }

    /**
     * Returns sanitized user information by user ID.
     */
    async getMe(userId: string): Promise<SanitizedUser> {
        const user = await this.authRepository.findById(userId);
        if (!user) {
            throw new NotFoundError('User not found');
        }

        return this.sanitizeUser(user);
    }
}
