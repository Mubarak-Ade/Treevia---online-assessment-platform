import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../shared/db/index.js';
import { assessments } from '../../shared/db/schema/assessment.js';
import {
    attempts,
    attemptAnswers,
    type Attempt,
    type NewAttempt,
    type AttemptAnswer,
    type NewAttemptAnswer,
} from '../../shared/db/schema/attempts.js';
import { AttemptWithAssessmentTitle, CompleteGradingData, IAttemptRepository } from './types.js';

export class AttemptRepository implements IAttemptRepository {
    async create(data: NewAttempt): Promise<Attempt> {
        const [attempt] = await db.insert(attempts).values(data).returning();
        return attempt;
    }

    async findById(id: string): Promise<Attempt | null> {
        const [attempt] = await db
            .select()
            .from(attempts)
            .where(eq(attempts.id, id));
        return attempt || null;
    }

    async findByToken(token: string): Promise<Attempt | null> {
        const [attempt] = await db
            .select()
            .from(attempts)
            .where(eq(attempts.token, token));
        return attempt || null;
    }

    async findByAssessmentAndStudent(assessmentId: string, studentId: string): Promise<Attempt | null> {
        const [attempt] = await db
            .select()
            .from(attempts)
            .where(and(
                eq(attempts.assessmentId, assessmentId),
                eq(attempts.studentId, studentId),
            ));
        return attempt || null;
    }

    /**
     * Grades an attempt only while it is still IN_PROGRESS. The conditional
     * update prevents two concurrent submit/expiry requests from grading the
     * same attempt twice; the loser gets `null`.
     */
    async completeGrading(attemptId: string, data: CompleteGradingData): Promise<Attempt | null> {
        const [attempt] = await db
            .update(attempts)
            .set({
                status: 'GRADED',
                score: data.score,
                maxScore: data.maxScore,
                percentage: data.percentage,
                correctAnswers: data.correctAnswers,
                totalQuestions: data.totalQuestions,
                submittedAt: sql`coalesce(${attempts.submittedAt}, now())`,
                gradedAt: new Date(),
                updatedAt: new Date(),
            })
            .where(and(eq(attempts.id, attemptId), eq(attempts.status, 'IN_PROGRESS')))
            .returning();
        return attempt || null;
    }

    async saveAnswer(data: NewAttemptAnswer): Promise<AttemptAnswer> {
        const [answer] = await db
            .insert(attemptAnswers)
            .values(data)
            .onConflictDoUpdate({
                target: [attemptAnswers.attemptId, attemptAnswers.questionId],
                set: {
                    selectedOptionId: data.selectedOptionId ?? null,
                    updatedAt: new Date(),
                },
            })
            .returning();
        return answer;
    }

    async bulkSaveAnswers(data: NewAttemptAnswer[]): Promise<void> {
        if (data.length === 0) return;

        // Postgres rejects an ON CONFLICT DO UPDATE that touches the same row
        // twice in one statement, so collapse duplicate questions first.
        const unique = new Map<string, NewAttemptAnswer>();
        for (const answer of data) {
            unique.set(`${answer.attemptId}:${answer.questionId}`, answer);
        }

        await db
            .insert(attemptAnswers)
            .values([...unique.values()])
            .onConflictDoUpdate({
                target: [attemptAnswers.attemptId, attemptAnswers.questionId],
                set: {
                    selectedOptionId: sql`excluded."selected_option_id"`,
                    updatedAt: new Date(),
                },
            });
    }

    async findAnswersByAttemptId(attemptId: string): Promise<AttemptAnswer[]> {
        return db
            .select()
            .from(attemptAnswers)
            .where(eq(attemptAnswers.attemptId, attemptId));
    }

    async findAttemptsByAssessmentId(assessmentId: string): Promise<Attempt[]> {
        return db
            .select()
            .from(attempts)
            .where(eq(attempts.assessmentId, assessmentId))
            .orderBy(desc(attempts.createdAt));
    }

    async findAttemptsByCreatorId(creatorId: string): Promise<AttemptWithAssessmentTitle[]> {
        const rows = await db
            .select({
                attempt: attempts,
                assessmentTitle: assessments.title,
            })
            .from(attempts)
            .innerJoin(assessments, eq(attempts.assessmentId, assessments.id))
            .where(eq(assessments.creator_id, creatorId))
            .orderBy(desc(attempts.createdAt));

        return rows.map((row) => ({
            ...row.attempt,
            assessmentTitle: row.assessmentTitle,
        }));
    }

    async findAnswersByAssessmentId(assessmentId: string): Promise<AttemptAnswer[]> {
        const rows = await db
            .select({ answer: attemptAnswers })
            .from(attemptAnswers)
            .innerJoin(attempts, eq(attemptAnswers.attemptId, attempts.id))
            .where(eq(attempts.assessmentId, assessmentId));

        return rows.map((row) => row.answer);
    }

    async findExpiredInProgress(cutoffMs: number): Promise<Attempt[]> {
        const cutoff = new Date(cutoffMs);
        return db
            .select()
            .from(attempts)
            .where(
                and(
                    eq(attempts.status, 'IN_PROGRESS'),
                    sql`${attempts.startedAt} < ${cutoff}`,
                ),
            );
    }
}
