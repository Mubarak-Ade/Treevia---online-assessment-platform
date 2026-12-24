import { Router } from 'express';
import { AssessmentController } from './controller.js';
import { validateBody, validateParams } from '../../shared/validation/index.js';
import { assessmentSchema, assessmentUpdateSchema } from '@treevia/validation';
import { assessmentParamsSchema } from './schema.js';
import { requireRole } from '../../shared/middleware/auth.middleware.js';

export const assessmentRouter = Router({mergeParams: true});
const assessmentController = new AssessmentController();

// Authorization first: unauthenticated callers should not be able to probe the
// request shape or consume validation work.
assessmentRouter.post('/', requireRole('educator', 'admin'), validateBody(assessmentSchema), assessmentController.create);
assessmentRouter.get('/', assessmentController.findAll);
assessmentRouter.get('/stats', assessmentController.stats);
assessmentRouter.get('/:id', validateParams(assessmentParamsSchema), assessmentController.findById)
assessmentRouter.put('/:id', validateParams(assessmentParamsSchema), validateBody(assessmentUpdateSchema), assessmentController.update)
assessmentRouter.delete('/:id', validateParams(assessmentParamsSchema), assessmentController.delete)
assessmentRouter.patch('/:id/publish', validateParams(assessmentParamsSchema), assessmentController.publish)
assessmentRouter.patch('/:id/unpublish', validateParams(assessmentParamsSchema), assessmentController.unpublish)
assessmentRouter.patch('/:id/close', validateParams(assessmentParamsSchema), assessmentController.close)
assessmentRouter.get('/:id/participants', validateParams(assessmentParamsSchema), assessmentController.participants)
assessmentRouter.get('/:id/results', validateParams(assessmentParamsSchema), assessmentController.results)
assessmentRouter.get('/:id/analytics', validateParams(assessmentParamsSchema), assessmentController.analytics)
