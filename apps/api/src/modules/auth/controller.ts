import { type Request, type Response, type NextFunction } from 'express';
import { cookieSecure, env } from '../../config/env.js';
import { AuthService } from './service.js';
import { ClientMeta } from './types.js';

const REFRESH_COOKIE_NAME = 'refreshToken';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

export class AuthController {
    private authService: AuthService;

    constructor(authService: AuthService = new AuthService()) {
        this.authService = authService;
    }

    private extractClientMeta(req: Request): ClientMeta {
        return {
            userAgent: req.headers['user-agent'],
            ipAddress: req.ip || req.socket.remoteAddress,
        };
    }

    private cookieOptions() {
        return {
            httpOnly: true,
            secure: cookieSecure,
            sameSite: env.COOKIE_SAME_SITE as 'lax' | 'strict' | 'none',
            path: REFRESH_COOKIE_PATH,
        };
    }

    private setRefreshCookie(res: Response, token: string) {
        res.cookie(REFRESH_COOKIE_NAME, token, {
            ...this.cookieOptions(),
            maxAge: env.REFRESH_TOKEN_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
        });
    }

    private clearRefreshCookie(res: Response) {
        res.clearCookie(REFRESH_COOKIE_NAME, this.cookieOptions());
    }

    register = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const clientMeta = this.extractClientMeta(req);
            const result = await this.authService.register(req.body, clientMeta);

            this.setRefreshCookie(res, result.refreshToken);

            // Keep the same raw `{ user, accessToken }` shape as login and /me.
            // The web client reads `response.data` directly; wrapping only this
            // one endpoint in `{ success, data }` silently broke registration.
            res.status(201).json({
                user: result.user,
                accessToken: result.accessToken,
            });
        } catch (error) {
            next(error);
        }
    };

    login = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const clientMeta = this.extractClientMeta(req);
            const result = await this.authService.login(req.body, clientMeta);

            this.setRefreshCookie(res, result.refreshToken);

            res.status(200).json({
                user: result.user,
                accessToken: result.accessToken,
            });
        } catch (error) {
            next(error);
        }
    };

    refresh = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

            const clientMeta = this.extractClientMeta(req);
            const result = await this.authService.refresh(refreshToken, clientMeta);
            this.setRefreshCookie(res, result.refreshToken);

            res.status(200).json({
                accessToken: result.accessToken,
            });
        } catch (error) {
            this.clearRefreshCookie(res);
            next(error);
        }
    };

    logout = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] || req.body?.refreshToken;

            await this.authService.logout(refreshToken);
            this.clearRefreshCookie(res);

            res.status(200).json({
                message: 'Logged out successfully',
            });
        } catch (error) {
            next(error);
        }
    };

    getMe = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const userId = req.user!.id;
            const user = await this.authService.getMe(userId);

            res.status(200).json({
                ...user,
            });
        } catch (error) {
            next(error);
        }
    };
}
