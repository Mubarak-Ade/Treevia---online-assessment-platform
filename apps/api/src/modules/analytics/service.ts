import { ForbiddenError, NotFoundError } from '@treevia/shared';
import { AssessmentRepository } from '../assessments/repository.js';
import { IAssessmentRepository } from '../assessments/types.js';
import { AttemptRepository } from '../attempts/repository.js';
import { IAttemptRepository } from '../attempts/types.js';
import { QuestionRepository } from '../questions/repository.js';
import { IQuestionRepository } from '../questions/types.js';
import type { Question, QuestionOption } from '../../shared/db/schema/questions.js';
import { letterGradeForPercentage } from '../grading/service.js';

export interface AssessmentResultItem {
    id: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    status: string;
    score: number;
    maxScore: number;
    percentage: number;
    letterGrade: string;
    startedAt: Date;
    submittedAt: Date | null;
    timeTakenMs: number;
}

export interface ScoreBucket {
    range: string;
    count: number;
    pct: number;
}

export interface QuestionPerformance {
    questionId: string;
    qNum: string;
    questionType: string;
    questionText: string;
    correctCount: number;
    totalGraded: number;
    correctRate: number;
    flag: string;
}

export interface AssessmentAnalytics {
    assessmentId: string;
    title: string;
    totalGraded: number;
    averageScore: number;
    highestScore: number;
    lowestScore: number;
    passRate: number;
    distribution: ScoreBucket[];
    questions: QuestionPerformance[];
}

export interface DashboardRecentAttempt {
    id: string;
    studentName: string;
    assessmentId: string;
    assessmentTitle: string;
    status: string;
    percentage: number | null;
    createdAt: Date;
    submittedAt: Date | null;
}

export interface DashboardStats {
    totalAssessments: number;
    totalParticipants: number;
    totalSubmissions: number;
    averageScore: number | null;
    countsByAssessment: Record<string, { participants: number; submissions: number }>;
    recentAttempts: DashboardRecentAttempt[];
}

type QuestionWithOptions = Question & { options?: QuestionOption[] };

const DISTRIBUTION_BUCKETS = [
    { range: '0–50%', min: 0, max: 50 },
    { range: '51–65%', min: 51, max: 65 },
    { range: '66–75%', min: 66, max: 75 },
    { range: '76–85%', min: 76, max: 85 },
    { range: '86–100%', min: 86, max: 100 },
];

export class AnalyticsService {
    private assessmentRepository: IAssessmentRepository;
    private attemptRepository: IAttemptRepository;
    private questionRepository: IQuestionRepository;

    constructor(
        assessmentRepository: IAssessmentRepository = new AssessmentRepository(),
        attemptRepository: IAttemptRepository = new AttemptRepository(),
        questionRepository: IQuestionRepository = new QuestionRepository(),
    ) {
        this.assessmentRepository = assessmentRepository;
        this.attemptRepository = attemptRepository;
        this.questionRepository = questionRepository;
    }

    private async getOwnedAssessment(assessmentId: string, userId: string) {
        const assessment = await this.assessmentRepository.findById(assessmentId);
        if (!assessment) {
            throw new NotFoundError('Assessment not found');
        }
        if (assessment.creator_id !== userId) {
            throw new ForbiddenError("You can't access this assessment");
        }
        return assessment;
    }

    async getAssessmentResults(
        assessmentId: string,
        userId: string,
    ): Promise<AssessmentResultItem[]> {
        await this.getOwnedAssessment(assessmentId, userId);

        const attempts = await this.attemptRepository.findAttemptsByAssessmentId(assessmentId);
        const graded = attempts.filter((attempt) => attempt.status === 'GRADED');

        return graded.map((attempt) => {
            const percentage = attempt.percentage ?? 0;
            const timeTakenMs = attempt.submittedAt
                ? Math.max(
                      0,
                      new Date(attempt.submittedAt).getTime() -
                          new Date(attempt.startedAt).getTime(),
                  )
                : 0;

            return {
                id: attempt.id,
                studentName: attempt.studentName,
                studentId: attempt.studentId,
                studentEmail: attempt.studentEmail,
                status: attempt.status,
                score: attempt.score ?? 0,
                maxScore: attempt.maxScore ?? 0,
                percentage,
                letterGrade: letterGradeForPercentage(percentage),
                startedAt: attempt.startedAt,
                submittedAt: attempt.submittedAt,
                timeTakenMs,
            };
        });
    }

    async getAssessmentAnalytics(
        assessmentId: string,
        userId: string,
    ): Promise<AssessmentAnalytics> {
        const assessment = await this.getOwnedAssessment(assessmentId, userId);
        const attempts = await this.attemptRepository.findAttemptsByAssessmentId(assessmentId);
        const graded = attempts.filter((attempt) => attempt.status === 'GRADED');
        const gradedIds = new Set(graded.map((attempt) => attempt.id));
        const totalGraded = graded.length;

        const percentages = graded.map((attempt) => attempt.percentage ?? 0);
        const averageScore =
            totalGraded > 0
                ? Math.round(percentages.reduce((sum, value) => sum + value, 0) / totalGraded)
                : 0;
        const highestScore = totalGraded > 0 ? Math.max(...percentages) : 0;
        const lowestScore = totalGraded > 0 ? Math.min(...percentages) : 0;
        const passed = percentages.filter((value) => value >= 50).length;
        const passRate = totalGraded > 0 ? Math.round((passed / totalGraded) * 100) : 0;

        const distribution: ScoreBucket[] = DISTRIBUTION_BUCKETS.map((bucket) => {
            const count = percentages.filter(
                (value) => value >= bucket.min && value <= bucket.max,
            ).length;
            return {
                range: bucket.range,
                count,
                pct: totalGraded > 0 ? Math.round((count / totalGraded) * 1000) / 10 : 0,
            };
        });

        const allAnswers = await this.attemptRepository.findAnswersByAssessmentId(assessmentId);
        const selectedByAttempt = new Map<string, Map<string, string | null>>();
        for (const answer of allAnswers) {
            if (!gradedIds.has(answer.attemptId)) continue;
            let selections = selectedByAttempt.get(answer.attemptId);
            if (!selections) {
                selections = new Map();
                selectedByAttempt.set(answer.attemptId, selections);
            }
            selections.set(answer.questionId, answer.selectedOptionId ?? null);
        }

        const questions = (await this.questionRepository.findByAssessmentId(
            assessmentId,
        )) as unknown as QuestionWithOptions[];

        const questionPerformance: QuestionPerformance[] = questions.map((question, index) => {
            const correctOption = (question.options ?? []).find((option) => option.isCorrect);
            let correctCount = 0;
            if (correctOption) {
                for (const selections of selectedByAttempt.values()) {
                    if (selections.get(question.id) === correctOption.id) {
                        correctCount += 1;
                    }
                }
            }
            const correctRate =
                totalGraded > 0 ? Math.round((correctCount / totalGraded) * 100) : 0;
            const flag =
                totalGraded === 0
                    ? 'No Data'
                    : correctRate < 50
                      ? 'Needs Review'
                      : correctRate >= 85
                        ? 'Optimal'
                        : 'Monitor';

            return {
                questionId: question.id,
                qNum: `Q${index + 1}`,
                questionType: question.questionType,
                questionText: question.questionText,
                correctCount,
                totalGraded,
                correctRate,
                flag,
            };
        });

        return {
            assessmentId: assessment.id,
            title: assessment.title,
            totalGraded,
            averageScore,
            highestScore,
            lowestScore,
            passRate,
            distribution,
            questions: questionPerformance,
        };
    }

    async getDashboardStats(userId: string): Promise<DashboardStats> {
        const assessments = await this.assessmentRepository.findAll(userId);
        const attempts = await this.attemptRepository.findAttemptsByCreatorId(userId);

        const countsByAssessment: Record<string, { participants: number; submissions: number }> =
            {};
        for (const assessment of assessments) {
            countsByAssessment[assessment.id] = { participants: 0, submissions: 0 };
        }

        for (const attempt of attempts) {
            if (!countsByAssessment[attempt.assessmentId]) {
                countsByAssessment[attempt.assessmentId] = { participants: 0, submissions: 0 };
            }
            countsByAssessment[attempt.assessmentId].participants += 1;
            if (attempt.status === 'GRADED') {
                countsByAssessment[attempt.assessmentId].submissions += 1;
            }
        }

        const graded = attempts.filter((attempt) => attempt.status === 'GRADED');
        const averageScore =
            graded.length > 0
                ? Math.round(
                      graded.reduce((sum, attempt) => sum + (attempt.percentage ?? 0), 0) /
                          graded.length,
                  )
                : null;

        const recentAttempts: DashboardRecentAttempt[] = attempts.slice(0, 10).map((attempt) => ({
            id: attempt.id,
            studentName: attempt.studentName,
            assessmentId: attempt.assessmentId,
            assessmentTitle: attempt.assessmentTitle,
            status: attempt.status,
            percentage: attempt.percentage,
            createdAt: attempt.createdAt,
            submittedAt: attempt.submittedAt,
        }));

        return {
            totalAssessments: assessments.length,
            totalParticipants: attempts.length,
            totalSubmissions: graded.length,
            averageScore,
            countsByAssessment,
            recentAttempts,
        };
    }
}
