import { z } from 'zod';

export const createAttemptSchema = z.object({
    assessmentId: z.uuid('Invalid assessment ID'),
    studentName: z.string().trim().min(1, 'Student name is required').max(255),
    studentId: z.string().trim().min(1, 'Student ID is required').max(100),
    studentEmail: z.string().trim().email('Invalid email address').max(255),
});

export const saveAnswerSchema = z.object({
    questionId: z.uuid('Invalid question ID'),
    selectedOptionId: z.uuid('Invalid option ID'),
});

export const bulkSaveAnswersSchema = z.object({
    answers: z
        .array(
            z.object({
                questionId: z.uuid('Invalid question ID'),
                selectedOptionId: z.uuid('Invalid option ID'),
            }),
        )
        .min(1, 'At least one answer is required')
        .max(500, 'Too many answers in one request'),
});

export const submitAttemptSchema = z.object({});

export type CreateAttemptInput = z.infer<typeof createAttemptSchema>;
export type SaveAnswerInput = z.infer<typeof saveAnswerSchema>;
export type BulkSaveAnswersInput = z.infer<typeof bulkSaveAnswersSchema>;
export type SubmitAttemptInput = z.infer<typeof submitAttemptSchema>;
