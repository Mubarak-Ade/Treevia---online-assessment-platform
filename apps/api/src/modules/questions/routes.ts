import { Router } from 'express';
import { QuestionController } from './controller.js';
import { validateBody, validateParams } from '../../shared/validation/index.js';
import {
    assessmentIdParamsSchema,
    questionSchema,
    questionUpdateSchema,
    questionReorderSchema,
    questionParamsSchema,
} from './schema.js';

export const questionRouter = Router({mergeParams: true});
const questionController = new QuestionController();

questionRouter.get('/', validateParams(assessmentIdParamsSchema), questionController.getQuestions);
questionRouter.post('/', validateParams(assessmentIdParamsSchema), validateBody(questionSchema), questionController.createQuestion);
questionRouter.get('/:questionId', validateParams(questionParamsSchema), questionController.getQuestion);
questionRouter.put('/:questionId', validateParams(questionParamsSchema), validateBody(questionUpdateSchema), questionController.updateQuestion);
questionRouter.delete('/:questionId', validateParams(questionParamsSchema), questionController.deleteQuestion);
questionRouter.patch('/reorder', validateParams(assessmentIdParamsSchema), validateBody(questionReorderSchema), questionController.reorderQuestions);
