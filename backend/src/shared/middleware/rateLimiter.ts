import type { RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import type { AppEnv } from '../../config/env.js'

export function createRateLimiter(
  env: Pick<AppEnv, 'RATE_LIMIT_WINDOW_MS' | 'RATE_LIMIT_MAX'>,
): RequestHandler {
  return rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    limit: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests. Please try again later.',
          requestId: req.requestId,
        },
      })
    },
  })
}
