import { randomUUID } from 'crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../../app/app.js';
import { SuccessResponse } from '../../lib/response.js';
import { User } from '../../shared/db/schema/users.js';

const registerUrl = '/api/v1/auth/register';

const createRegistrationPayload = () => {
    const rand = randomUUID().slice(0, 6);

    return {
        name: `educator-${rand}`,
        email: `edutest-${rand}@gmail.com`,
        password: "Password123!",
    };
};


describe(`POST ${registerUrl}`, () => {
    it('register user successfully', async () => {
        const payload = createRegistrationPayload();
        const response = await request(app)
            .post(registerUrl)
            .send(payload);
        const respond: SuccessResponse<{ user: User }> = response.body;
        expect(response.status).toBe(201);
        expect(respond.success).toBe(true);
        expect(respond.data.user.name).toBe(payload.name);
        expect(respond.data.user.email).toBe(payload.email);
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
