import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomBytes } from 'crypto';
import { eq, inArray } from 'drizzle-orm';
import { v7 as uuid } from 'uuid';

import { app } from '../app/app.js';
import { db } from '../shared/db/index.js';
import { users } from '../shared/db/schema/users.js';
import { assessments } from '../shared/db/schema/assessment.js';
import { questions, questionOptions } from '../shared/db/schema/questions.js';
import { attempts, attemptAnswers } from '../shared/db/schema/attempts.js';
import { createAccessToken } from '../shared/utils/crypto.js';

const runId = randomBytes(4).toString('hex');

const creatorId = uuid();
const otherCreatorId = uuid();
const mainAssessmentId = uuid();
const draftAId = uuid();
const draftBId = uuid();
const q1Id = uuid();
const q2Id = uuid();
const qA1Id = uuid();
const qB1Id = uuid();
const opt1Correct = uuid();
const opt1Wrong = uuid();
const opt2Correct = uuid();
const opt2Wrong = uuid();

let tokenA: string;
let tokenB: string;
let gradedAttemptId: string;
let gradedAttemptToken: string;

beforeAll(async () => {
    await db.insert(users).values([
        {
            id: creatorId,
            name: `hardening-educator-${runId}`,
            email: `hardening-educator-${runId}@treevia.test`,
            passwordHash: 'not-used',
            role: 'educator',
        },
        {
            id: otherCreatorId,
            name: `hardening-other-${runId}`,
            email: `hardening-other-${runId}@treevia.test`,
            passwordHash: 'not-used',
            role: 'educator',
        },
    ]);

    await db.insert(assessments).values([
        {
            id: mainAssessmentId,
            creator_id: creatorId,
            title: `Hardening Assessment ${runId}`,
            status: 'published',
            durationMinutes: 30,
            joinCode: `H${runId.slice(0, 5)}`,
        },
        {
            id: draftAId,
            creator_id: creatorId,
            title: `Draft A ${runId}`,
            status: 'draft',
            durationMinutes: 20,
            joinCode: `A${runId.slice(0, 5)}`,
        },
        {
            id: draftBId,
            creator_id: otherCreatorId,
            title: `Draft B ${runId}`,
            status: 'draft',
            durationMinutes: 20,
            joinCode: `B${runId.slice(0, 5)}`,
        },
    ]);

    await db.insert(questions).values([
        {
            id: q1Id,
            assessmentId: mainAssessmentId,
            questionType: 'MULTIPLE_CHOICE',
            questionText: 'Question one',
            points: 2,
            position: 0,
        },
        {
            id: q2Id,
            assessmentId: mainAssessmentId,
            questionType: 'MULTIPLE_CHOICE',
            questionText: 'Question two',
            points: 3,
            position: 1,
        },
        {
            id: qA1Id,
            assessmentId: draftAId,
            questionType: 'MULTIPLE_CHOICE',
            questionText: 'Draft A question',
            points: 1,
            position: 0,
        },
        {
            id: qB1Id,
            assessmentId: draftBId,
            questionType: 'MULTIPLE_CHOICE',
            questionText: 'Draft B question',
            points: 1,
            position: 0,
        },
    ]);

    await db.insert(questionOptions).values([
        { id: opt1Correct, questionId: q1Id, optionText: 'Correct 1', position: 0, isCorrect: true },
        { id: opt1Wrong, questionId: q1Id, optionText: 'Wrong 1', position: 1, isCorrect: false },
        { id: opt2Correct, questionId: q2Id, optionText: 'Correct 2', position: 0, isCorrect: true },
        { id: opt2Wrong, questionId: q2Id, optionText: 'Wrong 2', position: 1, isCorrect: false },
    ]);

    tokenA = await createAccessToken({
        sub: creatorId,
        email: `hardening-educator-${runId}@treevia.test`,
        role: 'educator',
    });
    tokenB = await createAccessToken({
        sub: otherCreatorId,
        email: `hardening-other-${runId}@treevia.test`,
        role: 'educator',
    });
});

afterAll(async () => {
    await db
        .delete(attempts)
        .where(inArray(attempts.assessmentId, [mainAssessmentId, draftAId, draftBId]));
    await db
        .delete(questionOptions)
        .where(inArray(questionOptions.questionId, [q1Id, q2Id, qA1Id, qB1Id]));
    await db.delete(questions).where(inArray(questions.id, [q1Id, q2Id, qA1Id, qB1Id]));
    await db
        .delete(assessments)
        .where(inArray(assessments.id, [mainAssessmentId, draftAId, draftBId]));
    await db.delete(users).where(inArray(users.id, [creatorId, otherCreatorId]));
});

describe('grading, answer persistence, and student results', () => {
    it('upserts answers, grades on submit, and exposes the result to the attempt holder', async () => {
        const created = await request(app)
            .post('/api/v1/attempts')
            .send({
                assessmentId: mainAssessmentId,
                studentName: 'Grading Student',
                studentId: `grading-${runId}`,
                studentEmail: `grading-${runId}@example.com`,
            });

        expect(created.status).toBe(201);
        gradedAttemptId = created.body.id;
        gradedAttemptToken = created.body.token;
        expect(gradedAttemptToken).toBeTruthy();

        const auth = { Authorization: `Bearer ${gradedAttemptToken}` };

        await request(app)
            .patch(`/api/v1/attempts/${gradedAttemptId}/answers`)
            .set(auth)
            .send({ questionId: q1Id, selectedOptionId: opt1Wrong })
            .expect(200);

        await request(app)
            .patch(`/api/v1/attempts/${gradedAttemptId}/answers/bulk`)
            .set(auth)
            .send({
                answers: [
                    { questionId: q1Id, selectedOptionId: opt1Correct },
                    { questionId: q2Id, selectedOptionId: opt2Wrong },
                ],
            })
            .expect(200);

        const storedAnswers = await db
            .select()
            .from(attemptAnswers)
            .where(eq(attemptAnswers.attemptId, gradedAttemptId));
        expect(storedAnswers).toHaveLength(2);
        expect(storedAnswers.find((a) => a.questionId === q1Id)?.selectedOptionId).toBe(
            opt1Correct,
        );
        expect(storedAnswers.find((a) => a.questionId === q2Id)?.selectedOptionId).toBe(
            opt2Wrong,
        );

        await request(app)
            .get(`/api/v1/attempts/${gradedAttemptId}/result`)
            .set(auth)
            .expect(409);

        const submitted = await request(app)
            .post(`/api/v1/attempts/${gradedAttemptId}/submit`)
            .set(auth);

        expect(submitted.status).toBe(200);
        expect(submitted.body.status).toBe('GRADED');
        expect(submitted.body.score).toBe(2);
        expect(submitted.body.maxScore).toBe(5);
        expect(submitted.body.percentage).toBe(40);
        expect(submitted.body.correctAnswers).toBe(1);
        expect(submitted.body.totalQuestions).toBe(2);
        expect(submitted.body.gradedAt).toBeTruthy();

        const result = await request(app)
            .get(`/api/v1/attempts/${gradedAttemptId}/result`)
            .set(auth);

        expect(result.status).toBe(200);
        expect(result.body).toMatchObject({
            attemptId: gradedAttemptId,
            assessmentId: mainAssessmentId,
            assessmentTitle: `Hardening Assessment ${runId}`,
            status: 'GRADED',
            score: 2,
            maxScore: 5,
            percentage: 40,
            correctAnswers: 1,
            totalQuestions: 2,
            letterGrade: 'F',
        });
        expect(result.body.timeTakenMs).toBeGreaterThanOrEqual(0);

        await request(app).get(`/api/v1/attempts/${gradedAttemptId}/result`).expect(401);

        await request(app)
            .patch(`/api/v1/attempts/${gradedAttemptId}/answers`)
            .set(auth)
            .send({ questionId: q1Id, selectedOptionId: opt1Correct })
            .expect(409);
    });
});

describe('attempt resume security', () => {
    it('refuses hijack attempts without the original token and resumes with it', async () => {
        const payload = {
            assessmentId: mainAssessmentId,
            studentName: 'Resume Student',
            studentId: `resume-${runId}`,
            studentEmail: `resume-${runId}@example.com`,
        };

        const created = await request(app).post('/api/v1/attempts').send(payload).expect(201);
        const { id: attemptId, token } = created.body;

        await request(app).post('/api/v1/attempts').send(payload).expect(409);
        await request(app)
            .post('/api/v1/attempts')
            .set('Authorization', `Bearer ${'0'.repeat(64)}`)
            .send(payload)
            .expect(409);

        const resumed = await request(app)
            .post('/api/v1/attempts')
            .set('Authorization', `Bearer ${token}`)
            .send(payload)
            .expect(201);

        expect(resumed.body.id).toBe(attemptId);
        expect(resumed.body.token).toBe(token);
    });

    it('no longer exposes the unauthenticated getAttempt endpoint', async () => {
        const response = await request(app)
            .post('/api/v1/attempts/getAttempt')
            .send({ studentId: `resume-${runId}`, assessmentId: mainAssessmentId });

        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
    });
});

describe('question reorder authorization', () => {
    it('rejects reordering questions that belong to another assessment', async () => {
        const response = await request(app)
            .patch(`/api/v1/assessments/${draftAId}/questions/reorder`)
            .set('Authorization', `Bearer ${tokenA}`)
            .send({
                questions: [
                    { id: qA1Id, position: 5 },
                    { id: qB1Id, position: 9 },
                ],
            });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('BAD_REQUEST');

        const [otherQuestion] = await db
            .select()
            .from(questions)
            .where(eq(questions.id, qB1Id));
        expect(otherQuestion.position).toBe(0);
    });

    it('allows the owner to reorder their own questions', async () => {
        await request(app)
            .patch(`/api/v1/assessments/${draftAId}/questions/reorder`)
            .set('Authorization', `Bearer ${tokenA}`)
            .send({ questions: [{ id: qA1Id, position: 7 }] })
            .expect(200);

        const [question] = await db.select().from(questions).where(eq(questions.id, qA1Id));
        expect(question.position).toBe(7);

        await request(app)
            .patch(`/api/v1/assessments/${draftAId}/questions/reorder`)
            .set('Authorization', `Bearer ${tokenB}`)
            .send({ questions: [{ id: qA1Id, position: 1 }] })
            .expect(403);
    });
});

describe('educator results, analytics, and dashboard stats', () => {
    it('returns real graded results and enforces ownership', async () => {
        const results = await request(app)
            .get(`/api/v1/assessments/${mainAssessmentId}/results`)
            .set('Authorization', `Bearer ${tokenA}`);

        expect(results.status).toBe(200);
        const row = results.body.find((item: { id: string }) => item.id === gradedAttemptId);
        expect(row).toBeTruthy();
        expect(row).toMatchObject({
            studentName: 'Grading Student',
            score: 2,
            maxScore: 5,
            percentage: 40,
            letterGrade: 'F',
        });

        await request(app)
            .get(`/api/v1/assessments/${mainAssessmentId}/results`)
            .set('Authorization', `Bearer ${tokenB}`)
            .expect(403);
    });

    it('computes score distribution and per-question analytics', async () => {
        const response = await request(app)
            .get(`/api/v1/assessments/${mainAssessmentId}/analytics`)
            .set('Authorization', `Bearer ${tokenA}`);

        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
            assessmentId: mainAssessmentId,
            totalGraded: 1,
            averageScore: 40,
            highestScore: 40,
            lowestScore: 40,
            passRate: 0,
        });

        const lowBucket = response.body.distribution.find(
            (bucket: { range: string }) => bucket.range === '0–50%',
        );
        expect(lowBucket).toMatchObject({ count: 1, pct: 100 });

        expect(response.body.questions).toHaveLength(2);
        expect(response.body.questions[0]).toMatchObject({
            questionId: q1Id,
            correctRate: 100,
            flag: 'Optimal',
        });
        expect(response.body.questions[1]).toMatchObject({
            questionId: q2Id,
            correctRate: 0,
            flag: 'Needs Review',
        });

        await request(app)
            .get(`/api/v1/assessments/${mainAssessmentId}/analytics`)
            .set('Authorization', `Bearer ${tokenB}`)
            .expect(403);
    });

    it('returns dashboard stats from real attempts', async () => {
        const response = await request(app)
            .get('/api/v1/assessments/stats')
            .set('Authorization', `Bearer ${tokenA}`);

        expect(response.status).toBe(200);
        expect(response.body.totalAssessments).toBe(2);
        expect(response.body.totalSubmissions).toBe(1);
        expect(response.body.averageScore).toBe(40);
        expect(response.body.countsByAssessment[mainAssessmentId].submissions).toBe(1);
        expect(response.body.recentAttempts.length).toBeGreaterThan(0);
    });
});

describe('CSRF origin protection for cookie endpoints', () => {
    it('rejects refresh and logout requests from an untrusted origin', async () => {
        await request(app)
            .post('/api/v1/auth/refresh')
            .set('Origin', 'https://evil.example')
            .expect(403);

        await request(app)
            .post('/api/v1/auth/logout')
            .set('Origin', 'https://evil.example')
            .expect(403);
    });
});
