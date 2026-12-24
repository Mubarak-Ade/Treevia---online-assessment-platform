import 'dotenv/config';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { env } from '../config/env.js';
import { authRouter } from '../modules/auth/routes.js';
import { AppError } from '../shared/errors/index.js';
import { httpLogger } from '../shared/logger/index.js';
import { assessmentRouter } from '../modules/assessments/routes.js';
import { questionRouter } from '../modules/questions/routes.js';
import { attemptRouter } from '../modules/attempts/routes.js';
import { requireAuth } from '../shared/middleware/auth.middleware.js';
import {
    apiRateLimiter,
    publicRateLimiter,
} from '../shared/middleware/rate-limiter.middleware.js';
import { AssessmentController } from '../modules/assessments/controller.js';
import { validateParams } from '../shared/validation/index.js';
import { joinCodeParamsSchema } from '../modules/assessments/schema.js';
import { pool } from '../shared/db/index.js';

export const app = express();

// Render (and similar PaaS hosts) terminate TLS at one reverse proxy. Without
// this, every user shares the proxy's IP for rate limiting.
const trustProxySetting = env.TRUST_PROXY.trim();
if (trustProxySetting === 'true') {
    app.set('trust proxy', true);
} else if (trustProxySetting === 'false') {
    app.set('trust proxy', false);
} else if (/^\d+$/.test(trustProxySetting)) {
    app.set('trust proxy', Number(trustProxySetting));
} else {
    app.set('trust proxy', trustProxySetting);
}

const assessmentController = new AssessmentController();

app.use(helmet());
app.use(httpLogger);

app.use(
    cors({
        origin: env.WEB_ORIGIN,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser(env.COOKIE_SECRET));

// Readiness/liveness probe: bypasses rate limiting and verifies the database
// connection so a DB outage marks the instance unhealthy.
app.get('/api/v1/health', async (_req: Request, res: Response) => {
    try {
        await pool.query('SELECT 1');
        res.status(200).json({
            status: 'ok',
            database: 'connected',
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        console.error(
            'Health check failed:',
            error instanceof Error ? error.message : 'database unavailable',
        );
        res.status(503).json({
            status: 'error',
            database: 'unavailable',
            timestamp: new Date().toISOString(),
        });
    }
});

app.use('/api/v1', apiRateLimiter);

app.use('/api/v1/auth', authRouter);
app.use(
    '/api/v1/assessments/join/:joinCode',
    publicRateLimiter,
    validateParams(joinCodeParamsSchema),
    assessmentController.lookup,
);
app.use('/api/v1/assessments', requireAuth, assessmentRouter);
app.use('/api/v1/assessments/:assessmentId/questions', requireAuth, questionRouter);
app.use('/api/v1/attempts', attemptRouter);

app.use((_req: Request, res: Response) => {
    res.status(404).json({
        error: {
            code: 'NOT_FOUND',
            message: 'Requested resource was not found',
        },
    });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            error: {
                code: err.code,
                message: err.message,
                details: err.details,
            },
        });
    }

    if (err instanceof SyntaxError && 'body' in err) {
        return res.status(400).json({
            error: {
                code: 'INVALID_JSON',
                message: 'Malformed JSON payload in request body',
            },
        });
    }

    console.error('Unhandled Server Error:', err);

    return res.status(500).json({
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: env.isProduction
                ? 'An unexpected error occurred. Please try again later.'
                : err.message || 'Internal Server Error',
        },
    });
});
