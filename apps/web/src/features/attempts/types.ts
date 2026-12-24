import { createAttemptSchema } from "@treevia/validation";
import z from "zod";

export interface Attempt {
    id: string;
    assessmentId: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED';
    token: string;
    startedAt: string;
    submittedAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface AttemptDetail {
    id: string;
    assessmentId: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    gradedAt: string | null;
    durationMinutes: number;
    expiresAt: string;
    isExpired: boolean;
    timeRemainingMs: number;
    score: number | null;
    maxScore: number | null;
    percentage: number | null;
    correctAnswers: number | null;
    totalQuestions: number | null;
    createdAt: string;
}

export interface AttemptResult {
    attemptId: string;
    assessmentId: string;
    assessmentTitle: string;
    studentName: string;
    status: string;
    score: number;
    maxScore: number;
    percentage: number;
    correctAnswers: number;
    totalQuestions: number;
    letterGrade: string;
    startedAt: string;
    submittedAt: string | null;
    timeTakenMs: number;
    durationMinutes: number;
}

export interface AttemptQuestion {
    id: string;
    number: number;
    text: string;
    options: { id: string; text: string }[];
}

export type CreateAttemptPayload = z.infer<typeof createAttemptSchema>

export interface SaveAnswerPayload {
    questionId: string;
    selectedOptionId: string;
}
