import { z } from 'zod';

// ─── Health ───────────────────────────────────────────────────────────────────

export const healthResponseSchema = z.object({
    status: z.literal('ok'),
    database: z.enum(['connected', 'unavailable']),
    timestamp: z.string().datetime(),
});

export type HealthResponseInput = z.infer<typeof healthResponseSchema>;

export {registerSchema, loginSchema, refreshTokenSchema} from './auth.js';
export type {RegisterInput, LoginInput} from './auth.js';

export { assessmentSchema, assessmentUpdateSchema } from './assessment.js';
export type { AssessmentInput, AssessmentUpdateInput } from './assessment.js';

export { questionSchema, questionUpdateSchema, questionReorderSchema, questionOptionSchema } from './question.js';
export type { QuestionInput, QuestionUpdateInput, QuestionReorderInput, QuestionOptionInput } from './question.js';
export { questionTypeEnum } from './question.js';
export type { QuestionTypeInput } from './question.js';
export {
    questionFormSchema,
    questionFormOptionSchema,
    questionValidationMessages,
} from './question.js';
export type { QuestionFormValues } from './question.js';

export { createAttemptSchema, saveAnswerSchema, bulkSaveAnswersSchema, submitAttemptSchema } from './attempt.js';
export type { CreateAttemptInput, SaveAnswerInput, BulkSaveAnswersInput, SubmitAttemptInput } from './attempt.js';
