import { ConflictError, NotFoundError } from '@treevia/shared';
import type { Question, QuestionOption } from '../../shared/db/schema/questions.js';
import type { AttemptAnswer } from '../../shared/db/schema/attempts.js';
import { AttemptRepository } from '../attempts/repository.js';
import { IAttemptRepository } from '../attempts/types.js';
import { QuestionRepository } from '../questions/repository.js';
import { IQuestionRepository } from '../questions/types.js';

export interface GradeResult {
    score: number;
    maxScore: number;
    percentage: number;
    correctAnswers: number;
    totalQuestions: number;
}

type QuestionWithOptions = Question & { options?: QuestionOption[] };

/**
 * Maps a 0-100 percentage to a conventional letter grade for display.
 */
export function letterGradeForPercentage(percentage: number): string {
    if (percentage >= 90) return 'A+';
    if (percentage >= 85) return 'A';
    if (percentage >= 80) return 'A-';
    if (percentage >= 75) return 'B+';
    if (percentage >= 70) return 'B';
    if (percentage >= 65) return 'B-';
    if (percentage >= 60) return 'C+';
    if (percentage >= 55) return 'C';
    if (percentage >= 50) return 'D';
    return 'F';
}

export class GradingService {
    private attemptRepository: IAttemptRepository;
    private questionRepository: IQuestionRepository;

    constructor(
        attemptRepository: IAttemptRepository = new AttemptRepository(),
        questionRepository: IQuestionRepository = new QuestionRepository(),
    ) {
        this.attemptRepository = attemptRepository;
        this.questionRepository = questionRepository;
    }

    calculateGrade(
        questions: QuestionWithOptions[],
        answers: AttemptAnswer[],
    ): GradeResult {
        const selectedByQuestion = new Map<string, string | null>();
        for (const answer of answers) {
            selectedByQuestion.set(answer.questionId, answer.selectedOptionId ?? null);
        }

        let score = 0;
        let maxScore = 0;
        let correctAnswers = 0;

        for (const question of questions) {
            maxScore += question.points;
            const options = question.options ?? [];
            const correctOption = options.find((option) => option.isCorrect);
            const selectedOptionId = selectedByQuestion.get(question.id);

            if (correctOption && selectedOptionId && selectedOptionId === correctOption.id) {
                correctAnswers += 1;
                score += question.points;
            }
        }

        const totalQuestions = questions.length;
        const percentage =
            maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

        return { score, maxScore, percentage, correctAnswers, totalQuestions };
    }

    async gradeAttempt(attemptId: string) {
        const attempt = await this.attemptRepository.findById(attemptId);
        if (!attempt) {
            throw new NotFoundError('Attempt not found');
        }

        if (attempt.status === 'GRADED') {
            return attempt;
        }
        if (attempt.status !== 'IN_PROGRESS') {
            throw new ConflictError('Attempt has already been submitted');
        }

        const questions = (await this.questionRepository.findByAssessmentId(
            attempt.assessmentId,
        )) as unknown as QuestionWithOptions[];
        const answers = await this.attemptRepository.findAnswersByAttemptId(attempt.id);
        const result = this.calculateGrade(questions, answers);

        const graded = await this.attemptRepository.completeGrading(attempt.id, result);
        if (!graded) {
            throw new ConflictError('Attempt has already been submitted');
        }

        return graded;
    }
}
