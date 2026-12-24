import { type Request, type Response, type NextFunction } from 'express';
import { ForbiddenError } from '../errors/index.js';
import { env } from '../../config/env.js';

/**
 * CSRF defence for endpoints authenticated by the refresh cookie.
 *
 * CORS prevents a cross-origin page from reading responses, but the browser
 * still attaches the cookie to cross-site POSTs when `SameSite=None`. Browsers
 * send `Origin` on those requests, so reject any request whose Origin is not
 * the configured web origin. Non-browser callers (tests, curl) may omit Origin.
 */
export function requireTrustedOrigin(req: Request, _res: Response, next: NextFunction) {
    const origin = req.headers.origin;

    if (origin && origin !== env.WEB_ORIGIN) {
        return next(new ForbiddenError('Request origin is not allowed'));
    }

    return next();
}
