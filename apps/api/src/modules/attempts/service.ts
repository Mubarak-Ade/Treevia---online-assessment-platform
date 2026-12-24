import { BadRequestError, ConflictError, NotFoundError, GoneError } from '@treevia/shared';
import { Attempt } from '../../shared/db/schema/attempts.js';
import { AssessmentRepository } from '../assessments/repository.js';
import { IAssessmentRepository } from '../assessments/types.js';
import { QuestionRepository } from '../questions/repository.js';
import { IQuestionRepository } from '../questions/types.js';
import { AttemptRepository } from './repository.js';
import { IAttemptRepository } from './types.js';
import { GradingService, letterGradeForPercentage } from '../grading/service.js';
import { v7 as uuid } from 'uuid';
import { createHash, randomBytes } from 'crypto';

export interface AttemptWithToken extends Attempt {
    token: string;
}

export interface AttemptQuestion {
    id: string;
    number: number;
    text: string;
    options: { id: string; text: string }[];
}

export interface AttemptDetail {
    id: string;
    assessmentId: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: string;
    startedAt: Date;
    submittedAt: Date | null;
    gradedAt: Date | null;
    durationMinutes: number;
    expiresAt: Date;
    isExpired: boolean;
    timeRemainingMs: number;
    score: number | null;
    maxScore: number | null;
    percentage: number | null;
    correctAnswers: number | null;
    totalQuestions: number | null;
    createdAt: Date;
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
    startedAt: Date;
    submittedAt: Date | null;
    timeTakenMs: number;
    durationMinutes: number;
}

export interface CreateAttemptInput {
    assessmentId: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
}

export class AttemptService {
    private attemptRepository: IAttemptRepository;
    private assessmentRepository: IAssessmentRepository;
    private questionRepository: IQuestionRepository;
    private gradingService: GradingService;

    constructor(
        attemptRepository: IAttemptRepository = new AttemptRepository(),
        assessmentRepository: IAssessmentRepository = new AssessmentRepository(),
        questionRepository: IQuestionRepository = new QuestionRepository(),
        gradingService: GradingService = new GradingService(attemptRepository, questionRepository),
    ) {
        this.attemptRepository = attemptRepository;
        this.assessmentRepository = assessmentRepository;
        this.questionRepository = questionRepository;
        this.gradingService = gradingService;
    }

    private generateToken(): string {
        return randomBytes(32).toString('hex');
    }

    private hashToken(token: string): string {
        return createHash('sha256').update(token).digest('hex');
    }

    private async getAssessmentDurationMinutes(assessmentId: string): Promise<number> {
        const assessment = await this.assessmentRepository.findById(assessmentId);
        if (!assessment) throw new NotFoundError('Assessment not found');
        return assessment.durationMinutes;
    }

    private assertInProgress(attempt: Attempt): void {
        if (attempt.status !== 'IN_PROGRESS') {
            throw new ConflictError('Attempt has already been submitted');
        }
    }

    private async assertTimeNotExpired(attempt: Attempt): Promise<void> {
        const durationMs =
            (await this.getAssessmentDurationMinutes(attempt.assessmentId)) * 60 * 1000;
        const elapsed = Date.now() - new Date(attempt.startedAt).getTime();
        if (elapsed > durationMs) {
            try {
                await this.gradingService.gradeAttempt(attempt.id);
            } catch {
                // Another concurrent request may already have graded it.
            }
            throw new GoneError('Time has expired — attempt was auto-submitted');
        }
    }

    async createAttempt(
        data: CreateAttemptInput,
        resumeToken?: string,
    ): Promise<AttemptWithToken> {
        const assessment = await this.assessmentRepository.findById(data.assessmentId);
        if (!assessment) {
            throw new NotFoundError('Assessment not found');
        }
        if (assessment.status !== 'published') {
            throw new ConflictError('Assessment is not available');
        }

        const existing = await this.attemptRepository.findByAssessmentAndStudent(
            data.assessmentId,
            data.studentId,
        );

        if (existing) {
            if (existing.status !== 'IN_PROGRESS') {
                throw new ConflictError('Attempt has already been submitted');
            }

            // Resuming an attempt requires the original secret. Without this
            // check, anyone who knows the student ID could create a fresh token
            // and take over an in-progress exam.
            if (!resumeToken || this.hashToken(resumeToken) !== existing.token) {
                throw new ConflictError(
                    'An attempt already exists for this student. Resume it using the original attempt token.',
                );
            }

            return { ...existing, token: resumeToken };
        }

        const token = this.generateToken();
        const tokenHash = this.hashToken(token);
        const attempt = await this.attemptRepository.create({
            id: uuid(),
            assessmentId: data.assessmentId,
            studentName: data.studentName,
            studentId: data.studentId,
            studentEmail: data.studentEmail,
            token: tokenHash,
        });

        return { ...attempt, token };
    }

    async getAttempt(attemptId: string): Promise<AttemptDetail> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) {
            throw new NotFoundError('Attempt not found');
        }

        const durationMinutes = await this.getAssessmentDurationMinutes(attempt.assessmentId);
        const durationMs = durationMinutes * 60 * 1000;
        const elapsed = Date.now() - new Date(attempt.startedAt).getTime();
        const timeRemainingMs = Math.max(0, durationMs - elapsed);

        return {
            id: attempt.id,
            assessmentId: attempt.assessmentId,
            studentName: attempt.studentName,
            studentId: attempt.studentId,
            studentEmail: attempt.studentEmail,
            status: attempt.status,
            startedAt: attempt.startedAt,
            submittedAt: attempt.submittedAt,
            gradedAt: attempt.gradedAt,
            durationMinutes,
            expiresAt: new Date(new Date(attempt.startedAt).getTime() + durationMs),
            isExpired: elapsed > durationMs,
            timeRemainingMs,
            score: attempt.score,
            maxScore: attempt.maxScore,
            percentage: attempt.percentage,
            correctAnswers: attempt.correctAnswers,
            totalQuestions: attempt.totalQuestions,
            createdAt: attempt.createdAt,
        };
    }

    async getAttemptResult(attemptId: string): Promise<AttemptResult> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) {
            throw new NotFoundError('Attempt not found');
        }
        if (attempt.status !== 'GRADED') {
            throw new ConflictError('Attempt has not been graded yet');
        }

        const assessment = await this.assessmentRepository.findById(attempt.assessmentId);
        if (!assessment) {
            throw new NotFoundError('Assessment not found');
        }

        const percentage = attempt.percentage ?? 0;
        const timeTakenMs = attempt.submittedAt
            ? Math.max(
                  0,
                  new Date(attempt.submittedAt).getTime() -
                      new Date(attempt.startedAt).getTime(),
              )
            : 0;

        return {
            attemptId: attempt.id,
            assessmentId: attempt.assessmentId,
            assessmentTitle: assessment.title,
            studentName: attempt.studentName,
            status: attempt.status,
            score: attempt.score ?? 0,
            maxScore: attempt.maxScore ?? 0,
            percentage,
            correctAnswers: attempt.correctAnswers ?? 0,
            totalQuestions: attempt.totalQuestions ?? 0,
            letterGrade: letterGradeForPercentage(percentage),
            startedAt: attempt.startedAt,
            submittedAt: attempt.submittedAt,
            timeTakenMs,
            durationMinutes: assessment.durationMinutes,
        };
    }

    async getAttemptQuestions(attemptId: string): Promise<AttemptQuestion[]> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) {
            throw new NotFoundError('Attempt not found');
        }

        const questions = await this.questionRepository.findByAssessmentId(attempt.assessmentId);
        const sorted = [...questions].sort((a, b) => a.position - b.position);

        return Promise.all(
            sorted.map(async (q, idx) => {
                const options = await this.questionRepository.findOptionsByQuestionId(q.id);
                return {
                    id: q.id,
                    number: idx + 1,
                    text: q.questionText,
                    options: options.map((o) => ({ id: o.id, text: o.optionText })),
                };
            }),
        );
    }

    async getAttemptAnswers(attemptId: string): Promise<Record<string, string>> {
        const answers = await this.attemptRepository.findAnswersByAttemptId(attemptId);
        const map: Record<string, string> = {};
        for (const a of answers) {
            if (a.selectedOptionId) {
                map[a.questionId] = a.selectedOptionId;
            }
        }
        return map;
    }

    async saveAnswer(
        attemptId: string,
        questionId: string,
        selectedOptionId: string,
    ): Promise<void> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) throw new NotFoundError('Attempt not found');
        this.assertInProgress(attempt);
        await this.assertTimeNotExpired(attempt);

        const question = await this.questionRepository.findById(questionId, attempt.assessmentId);
        if (!question) {
            throw new BadRequestError('Question does not belong to this assessment');
        }

        const options = await this.questionRepository.findOptionsByQuestionId(questionId);
        if (!options.some((o) => o.id === selectedOptionId)) {
            throw new BadRequestError('Option does not belong to this question');
        }

        await this.attemptRepository.saveAnswer({
            id: uuid(),
            attemptId,
            questionId,
            selectedOptionId,
        });
    }

    async bulkSaveAnswers(
        attemptId: string,
        answers: { questionId: string; selectedOptionId: string }[],
    ): Promise<void> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) throw new NotFoundError('Attempt not found');
        this.assertInProgress(attempt);
        await this.assertTimeNotExpired(attempt);

        const questions = await this.questionRepository.findByAssessmentId(attempt.assessmentId);
        const questionIds = new Set(questions.map((q) => q.id));

        for (const answer of answers) {
            if (!questionIds.has(answer.questionId)) {
                throw new BadRequestError(
                    `Question ${answer.questionId} does not belong to this assessment`,
                );
            }
            const options = await this.questionRepository.findOptionsByQuestionId(
                answer.questionId,
            );
            if (!options.some((o) => o.id === answer.selectedOptionId)) {
                throw new BadRequestError(
                    `Option ${answer.selectedOptionId} does not belong to question ${answer.questionId}`,
                );
            }
        }

        // Keep the last selection if the same question appears twice in a batch.
        const latestByQuestion = new Map<string, string>();
        for (const answer of answers) {
            latestByQuestion.set(answer.questionId, answer.selectedOptionId);
        }

        await this.attemptRepository.bulkSaveAnswers(
            [...latestByQuestion.entries()].map(([questionId, selectedOptionId]) => ({
                id: uuid(),
                attemptId,
                questionId,
                selectedOptionId,
            })),
        );
    }

    async submitAttempt(attemptId: string): Promise<Attempt> {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) throw new NotFoundError('Attempt not found');
        this.assertInProgress(attempt);

        return this.gradingService.gradeAttempt(attemptId);
    }
}
