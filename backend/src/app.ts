import express from 'express'
import type { Express } from 'express'
import helmet from 'helmet'
import type { Logger } from 'pino'
import type { AppEnv } from './config/env.js'
import { createHealthRouter } from './modules/health/health.routes.js'
import { createCorsMiddleware } from './shared/middleware/cors.js'
import { createErrorHandler } from './shared/middleware/errorHandler.js'
import { createHttpLogger } from './shared/middleware/httpLogger.js'
import { notFoundHandler } from './shared/middleware/notFoundHandler.js'
import { createRateLimiter } from './shared/middleware/rateLimiter.js'
import { requestIdMiddleware } from './shared/middleware/requestId.js'

export interface CreateAppOptions {
  env: AppEnv
  logger: Logger
}

export function createApp({ env, logger }: CreateAppOptions): Express {
  const app = express()

  app.disable('x-powered-by')
  if (env.TRUST_PROXY > 0) {
    app.set('trust proxy', env.TRUST_PROXY)
  }
  app.use(requestIdMiddleware)
  app.use(createHttpLogger(logger))
  app.use(helmet())
  app.use(createCorsMiddleware(env.allowedOrigins))
  app.use(express.json({ limit: '100kb' }))
  app.use('/api', createRateLimiter(env))

  app.use('/api/v1/health', createHealthRouter())

  app.use(notFoundHandler)
  app.use(createErrorHandler(logger, env.NODE_ENV))

  return app
}
