import type { RequestHandler } from 'express'
import type { Logger } from 'pino'
import { pinoHttp } from 'pino-http'

export function createHttpLogger(logger: Logger): RequestHandler {
  return pinoHttp({
    logger,
    genReqId(req) {
      return (req as { requestId?: string }).requestId ?? 'unknown'
    },
    customLogLevel(_req, res, error) {
      if (error || res.statusCode >= 500) {
        return 'error'
      }
      if (res.statusCode >= 400) {
        return 'warn'
      }
      return 'info'
    },
    customSuccessMessage(req, res) {
      return `${req.method ?? 'UNKNOWN'} ${req.url ?? '/'} -> ${res.statusCode}`
    },
    customErrorMessage(req, res) {
      return `${req.method ?? 'UNKNOWN'} ${req.url ?? '/'} -> ${res.statusCode}`
    },
  }) as unknown as RequestHandler
}
