import { type Request, type Response, type NextFunction } from 'express';
import { AssessmentService } from './service.js';
import { AnalyticsService } from '../analytics/service.js';

export class AssessmentController {
    private assessmentService: AssessmentService;
    private analyticsService: AnalyticsService;

    constructor(
        assessmentService: AssessmentService = new AssessmentService(),
        analyticsService: AnalyticsService = new AnalyticsService(),
    ) {
        this.assessmentService = assessmentService;
        this.analyticsService = analyticsService;
    }

    create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const body = req.body;
            const userId = req.user!.id;
            const result = await this.assessmentService.create(body, userId);
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    };
    findAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.id;
            const result = await this.assessmentService.findAll(userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };
    findById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.findById(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };
    update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.update(req.body, userId, assessmentId);
            res.status(201).json(result);
        } catch (error) {
            next(error);
        }
    };

    delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.delete(assessmentId, userId);
            res.status(204).json(result);
        } catch (error) {
            next(error);
        }
    };

    publish = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.publish(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    close = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.close(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    unpublish = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.unpublish(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    lookup = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const joinCode = req.params.joinCode as string;
            const result = await this.assessmentService.lookupByJoinCode(joinCode);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    participants = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.assessmentService.getParticipants(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    results = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.analyticsService.getAssessmentResults(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    analytics = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const assessmentId = req.params.id as string;
            const userId = req.user!.id;
            const result = await this.analyticsService.getAssessmentAnalytics(assessmentId, userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };

    stats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const userId = req.user!.id;
            const result = await this.analyticsService.getDashboardStats(userId);
            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    };
}
