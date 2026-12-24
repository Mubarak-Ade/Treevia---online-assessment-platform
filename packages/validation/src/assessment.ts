import { z } from 'zod';

const trimmedString = (max: number) => z.string().trim().max(max);

export const assessmentSchema = z.object({
    title: z
        .string()
        .trim()
        .min(2, 'Title must be atleast 2 characters')
        .max(255, 'Title must not exceed 255 characters'),
    description: trimmedString(255).optional(),
    durationMinutes: z
        .number()
        .int()
        .min(1, 'Duration must be atleast 1 minute')
        .max(1440, 'Duration must not exceed 1440 minutes'),
});

export const assessmentUpdateSchema = z.object({
    title: z
        .string()
        .trim()
        .min(2, 'Title must be atleast 2 characters')
        .max(255, 'Title must not exceed 255 characters')
        .optional(),
    description: trimmedString(255).optional(),
    durationMinutes: z
        .number()
        .int()
        .min(1, 'Duration must be atleast 1 minute')
        .max(1440, 'Duration must not exceed 1440 minutes')
        .optional(),
});

export type AssessmentInput = z.infer<typeof assessmentSchema>;
export type AssessmentUpdateInput = z.infer<typeof assessmentUpdateSchema>;
