import cors from 'cors'
import type { RequestHandler } from 'express'
import { ForbiddenError } from '../errors/AppError.js'

export function createCorsMiddleware(
  allowedOrigins: ReadonlyArray<string>,
): RequestHandler {
  const allowedSet = new Set(allowedOrigins)

  return cors({
    origin(origin, callback) {
      // Allow requests without an Origin header (e.g., same-origin proxy, curl, health checks).
      if (!origin) {
        callback(null, true)
        return
      }

      if (allowedSet.has(origin)) {
        callback(null, true)
        return
      }

      callback(new ForbiddenError('Origin not allowed by CORS.', 'CORS_ORIGIN_DENIED'))
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Request-Id', 'X-CSRF-Token'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  })
}
