import z from "zod";

export const questionTypeEnum = z.enum(['MULTIPLE_CHOICE', 'TRUE_FALSE']);
export type QuestionTypeInput = z.infer<typeof questionTypeEnum>;

export const questionOptionSchema = z.object({
    optionText: z.string().trim().min(1, "Option text cannot be empty").max(1000, "Option text must not exceed 1000 characters"),
    isCorrect: z.boolean().default(false),
    position: z.number().int().min(0).default(0),
});

export const questionSchema = z.object({
    questionType: questionTypeEnum,
    questionText: z.string().trim().min(1, "Question text cannot be empty").max(2000),
    points: z.number().int().min(0, "Points must be >= 0").max(1000, "Points must not exceed 1000").default(0),
    position: z.number().int().min(0, "Position must be >= 0").default(0),
    options: z.array(questionOptionSchema).min(1, "At least one option is required").max(20, "A question may have at most 20 options"),
});

export const questionUpdateSchema = z.object({
    questionType: questionTypeEnum.optional(),
    questionText: z.string().trim().min(1).max(2000).optional(),
    points: z.number().int().min(0).max(1000).optional(),
    position: z.number().int().min(0).optional(),
    options: z.array(questionOptionSchema).max(20, "A question may have at most 20 options").optional(),
});

export const questionReorderSchema = z.object({
    questions: z.array(z.object({
        id: z.string().uuid("Invalid question ID"),
        position: z.number().int().min(0),
    })).min(1, "Questions array must contain at least one item"),
});

// ─── Client-side question form (react-hook-form) ─────────────────────────────
// Same rules as questionSchema, but shaped for the question builder form:
// no `position` (kept by the form container) and no field defaults so the
// input type and output type are identical (required by react-hook-form).

export const questionValidationMessages = {
    questionText: 'Question prompt is required.',
    optionsMin: 'Multiple choice requires at least 2 options.',
    correctAnswer: 'Must have exactly 1 correct answer.',
    optionText: 'All options must have text.',
    points: 'Points must be zero or greater.',
} as const;

export const questionFormOptionSchema = z.object({
    optionText: z.string().trim().min(1, questionValidationMessages.optionText),
    isCorrect: z.boolean(),
});

export const questionFormSchema = z
    .object({
        questionType: questionTypeEnum,
        questionText: z
            .string()
            .trim()
            .min(1, questionValidationMessages.questionText)
            .max(2000),
        points: z.number().int().min(0, questionValidationMessages.points),
        options: z.array(questionFormOptionSchema).min(1, 'At least one option is required'),
    })
    .superRefine((value, ctx) => {
        if (value.questionType === 'MULTIPLE_CHOICE' && value.options.length < 2) {
            ctx.addIssue({
                code: 'custom',
                path: ['options'],
                message: questionValidationMessages.optionsMin,
            });
        }
        const correctCount = value.options.filter((option) => option.isCorrect).length;
        if (correctCount !== 1) {
            ctx.addIssue({
                code: 'custom',
                path: ['options'],
                message: questionValidationMessages.correctAnswer,
            });
        }
    });

export type QuestionFormValues = z.infer<typeof questionFormSchema>;

export type QuestionInput = z.infer<typeof questionSchema>
export type QuestionUpdateInput = z.infer<typeof questionUpdateSchema>
export type QuestionReorderInput = z.infer<typeof questionReorderSchema>
export type QuestionOptionInput = z.infer<typeof questionOptionSchema>
