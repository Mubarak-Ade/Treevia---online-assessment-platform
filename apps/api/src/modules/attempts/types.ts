import { Attempt, NewAttempt, AttemptAnswer, NewAttemptAnswer } from '../../shared/db/schema/attempts.js';

export interface AttemptWithAssessmentTitle extends Attempt {
    assessmentTitle: string;
}

export interface CompleteGradingData {
    score: number;
    maxScore: number;
    percentage: number;
    correctAnswers: number;
    totalQuestions: number;
}

export interface IAttemptRepository {
    create(data: NewAttempt): Promise<Attempt>;
    findById(id: string): Promise<Attempt | null>;
    findByToken(token: string): Promise<Attempt | null>;
    findByAssessmentAndStudent(assessmentId: string, studentId: string): Promise<Attempt | null>;
    completeGrading(attemptId: string, data: CompleteGradingData): Promise<Attempt | null>;
    saveAnswer(data: NewAttemptAnswer): Promise<AttemptAnswer>;
    bulkSaveAnswers(data: NewAttemptAnswer[]): Promise<void>;
    findAnswersByAttemptId(attemptId: string): Promise<AttemptAnswer[]>;
    findAttemptsByAssessmentId(assessmentId: string): Promise<Attempt[]>;
    findAttemptsByCreatorId(creatorId: string): Promise<AttemptWithAssessmentTitle[]>;
    findAnswersByAssessmentId(assessmentId: string): Promise<AttemptAnswer[]>;
    findExpiredInProgress(cutoffMs: number): Promise<Attempt[]>;
}
