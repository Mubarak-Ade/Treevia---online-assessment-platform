import { randomUUID } from 'crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../../app/app.js';

const registerUrl = '/api/v1/auth/register';
const loginUrl = '/api/v1/auth/login';
const refreshUrl = '/api/v1/auth/refresh';
const logoutUrl = '/api/v1/auth/logout';
const meUrl = '/api/v1/auth/me';

const createRegistrationPayload = () => {
    const rand = randomUUID().slice(0, 6);

    return {
        name: `educator-${rand}`,
        email: `edutest-${rand}@gmail.com`,
        password: 'Password123!',
    };
};

type CookieResponse = {
    headers: Record<string, string | string[] | undefined>;
};

/** Extracts only `name=value`; cookie attributes are not valid in a request. */
const getRefreshCookie = (response: CookieResponse): string | undefined => {
    const header = response.headers['set-cookie'];
    const cookies = Array.isArray(header) ? header : header ? [header] : [];
    return cookies
        .find((cookie) => cookie.startsWith('refreshToken='))
        ?.split(';')[0];
};

describe(`POST ${registerUrl}`, () => {
    it('register user successfully', async () => {
        const payload = createRegistrationPayload();
        const response = await request(app)
            .post(registerUrl)
            .send(payload);

        expect(response.status).toBe(201);
        expect(response.body.user.name).toBe(payload.name);
        expect(response.body.user.email).toBe(payload.email);
        expect(response.body.user.passwordHash).toBeUndefined();
        expect(response.body.accessToken).toBeTruthy();
        expect(getRefreshCookie(response)).toBeTruthy();
    });

    it('return invalid or missing input', async () => {
        const payload = createRegistrationPayload();
        const response = await request(app)
            .post(registerUrl)
            .send({ email: payload.email, password: payload.password });
        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 409, user already exist', async () => {
        const payload = createRegistrationPayload();
        const first = await request(app)
            .post(registerUrl)
            .send(payload);

        const second = await request(app)
            .post(registerUrl)
            .send(payload);
        expect(first.status).toBe(201);
        expect(second.status).toBe(409);
        expect(second.body.error.code).toBe('CONFLICT');
    });
});

describe('auth lifecycle', () => {
    it('logs in, rotates the refresh token, rejects reuse, and logs out', async () => {
        const payload = createRegistrationPayload();

        const registered = await request(app)
            .post(registerUrl)
            .send(payload)
            .expect(201);

        const me = await request(app)
            .get(meUrl)
            .set('Authorization', `Bearer ${registered.body.accessToken}`)
            .expect(200);
        expect(me.body.email).toBe(payload.email);

        await request(app).get(meUrl).expect(401);

        const login = await request(app)
            .post(loginUrl)
            .send({ email: payload.email, password: payload.password })
            .expect(200);

        const loginCookie = getRefreshCookie(login);
        expect(loginCookie).toBeTruthy();

        const refreshed = await request(app)
            .post(refreshUrl)
            .set('Cookie', loginCookie as string)
            .expect(200);

        const rotatedCookie = getRefreshCookie(refreshed);
        expect(refreshed.body.accessToken).toBeTruthy();
        expect(rotatedCookie).toBeTruthy();
        expect(rotatedCookie).not.toBe(loginCookie);

        // The presented token is single-use.
        await request(app)
            .post(refreshUrl)
            .set('Cookie', loginCookie as string)
            .expect(401);

        // A rejected reuse must not invalidate the rotation winner.
        const secondRefresh = await request(app)
            .post(refreshUrl)
            .set('Cookie', rotatedCookie as string)
            .expect(200);

        const finalCookie = getRefreshCookie(secondRefresh);
        expect(finalCookie).toBeTruthy();

        await request(app)
            .post(logoutUrl)
            .set('Cookie', finalCookie as string)
            .expect(200);

        await request(app)
            .post(refreshUrl)
            .set('Cookie', finalCookie as string)
            .expect(401);
    });

    it('rejects a malformed access token', async () => {
        await request(app)
            .get(meUrl)
            .set('Authorization', 'Bearer not-a-real-token')
            .expect(401);
    });
});
