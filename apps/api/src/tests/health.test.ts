import { describe, it } from 'vitest';
import request from 'supertest';
import { app } from '../app/app.js';
import { expect } from 'vitest';

describe('GET /api/v1/health', () => {
    it('should return a health status', async () => {
        const response = await request(app).get('/api/v1/health');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ status: 'ok' });
    });
});
