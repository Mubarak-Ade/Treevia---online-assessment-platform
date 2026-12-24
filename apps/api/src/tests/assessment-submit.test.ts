import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { v7 as uuid } from 'uuid';

import { app } from '../app/app.js';
import { db } from '../shared/db/index.js';
import { users } from '../shared/db/schema/users.js';
import { assessments } from '../shared/db/schema/assessment.js';
import { questions, questionOptions } from '../shared/db/schema/questions.js';
import { attempts } from '../shared/db/schema/attempts.js';

const submitUrl = (attemptId: string) => `/api/v1/attempts/${attemptId}/submit`;

const runId = randomUUID().slice(0, 8);
const assessmentDurationMinutes = 30;

let creatorId: string;
let assessmentId: string;
let questionId: string;

beforeAll(async () => {
    creatorId = uuid();
    assessmentId = uuid();
    questionId = uuid();

    await db.insert(users).values({
        id: creatorId,
        name: `submit-test-${runId}`,
        email: `submit-test-${runId}@treevia.test`,
        passwordHash: 'not-used-by-this-test',
    });

    await db.insert(assessments).values({
        id: assessmentId,
        creator_id: creatorId,
        title: `Submit test ${runId}`,
        status: 'published',
        durationMinutes: assessmentDurationMinutes,
        joinCode: runId.slice(0, 6),
    });

    await db.insert(questions).values({
        id: questionId,
        assessmentId,
        questionType: 'MULTIPLE_CHOICE',
        questionText: 'Which option is correct?',
        points: 1,
        position: 0,
    });

    await db.insert(questionOptions).values({
        id: uuid(),
        questionId,
        optionText: 'The correct answer',
        position: 0,
        isCorrect: true,
    });
});

afterAll(async () => {
    await db.delete(attempts).where(eq(attempts.assessmentId, assessmentId));
    await db.delete(questionOptions).where(eq(questionOptions.questionId, questionId));
    await db.delete(questions).where(eq(questions.assessmentId, assessmentId));
    await db.delete(assessments).where(eq(assessments.id, assessmentId));
    await db.delete(users).where(eq(users.id, creatorId));
});

interface CreateAttemptOptions {
    status?: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';
    startedAt?: Date;
}

/**
 * Inserts an attempt and returns the id plus the raw token. Only the SHA-256
 * hash is stored, exactly like AttemptService.createAttempt does.
 */
async function createAttempt(options: CreateAttemptOptions = {}) {
    const attemptId = uuid();
    const token = randomBytes(32).toString('hex');
    const status = options.status ?? 'IN_PROGRESS';

    await db.insert(attempts).values({
        id: attemptId,
        assessmentId,
        studentName: `Student ${attemptId.slice(0, 8)}`,
        studentId: `student-${attemptId}`,
        studentEmail: `student-${attemptId.slice(0, 8)}@example.com`,
        status,
        token: createHash('sha256').update(token).digest('hex'),
        startedAt: options.startedAt ?? new Date(),
        submittedAt: status === 'SUBMITTED' ? new Date() : null,
    });

    return { attemptId, token };
}

function submit(attemptId: string, token?: string) {
    const requestBuilder = request(app).post(submitUrl(attemptId));

    return token ? requestBuilder.set('Authorization', `Bearer ${token}`) : requestBuilder;
}

describe(`POST ${submitUrl(':attemptId')}`, () => {
    it('returns 401 when no attempt token is provided', async () => {
        const { attemptId } = await createAttempt();

        const response = await submit(attemptId);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns 401 when the attempt token is invalid', async () => {
        const { attemptId } = await createAttempt();

        const response = await submit(attemptId, randomBytes(32).toString('hex'));

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('UNAUTHORIZED');
    });

    it("returns 403 when the token belongs to another attempt", async () => {
        const first = await createAttempt();
        const second = await createAttempt();

        const response = await submit(second.attemptId, first.token);

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });

    it('submits an in-progress attempt, grades it, and records the submission time', async () => {
        const { attemptId, token } = await createAttempt();

        const response = await submit(attemptId, token);

        expect(response.status).toBe(200);
        expect(response.body.id).toBe(attemptId);
        expect(response.body.status).toBe('GRADED');
        expect(response.body.submittedAt).toBeTruthy();
        expect(response.body.gradedAt).toBeTruthy();
        expect(response.body.score).toBe(0);
        expect(response.body.maxScore).toBe(1);
        expect(response.body.percentage).toBe(0);
        expect(response.body.correctAnswers).toBe(0);
        expect(response.body.totalQuestions).toBe(1);

        const [stored] = await db.select().from(attempts).where(eq(attempts.id, attemptId));
        expect(stored.status).toBe('GRADED');
        expect(stored.submittedAt).toBeInstanceOf(Date);
        expect(stored.gradedAt).toBeInstanceOf(Date);
        expect(stored.maxScore).toBe(1);
    });

    it('returns 409 when the attempt has already been submitted', async () => {
        const { attemptId, token } = await createAttempt({ status: 'SUBMITTED' });

        const response = await submit(attemptId, token);

        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('CONFLICT');
        expect(response.body.error.message).toBe('Attempt has already been submitted');
    });

    it('auto-submits an expired attempt and rejects the submit request', async () => {
        const startedAt = new Date(
            Date.now() - (assessmentDurationMinutes + 1) * 60 * 1000,
        );
        const { attemptId, token } = await createAttempt({ startedAt });

        const response = await submit(attemptId, token);

        // The auth middleware submits expired attempts before the controller
        // runs, so the controller then reports the attempt as already submitted.
        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('CONFLICT');

        const [stored] = await db.select().from(attempts).where(eq(attempts.id, attemptId));
        expect(stored.status).toBe('GRADED');
        expect(stored.submittedAt).toBeInstanceOf(Date);
        expect(stored.gradedAt).toBeInstanceOf(Date);
        expect(stored.maxScore).toBe(1);
    });

    it('rejects a second submit with 409', async () => {
        const { attemptId, token } = await createAttempt();

        const first = await submit(attemptId, token);
        const second = await submit(attemptId, token);

        expect(first.status).toBe(200);
        expect(second.status).toBe(409);
        expect(second.body.error.code).toBe('CONFLICT');
    });
});
