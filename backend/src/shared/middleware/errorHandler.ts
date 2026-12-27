import type { ErrorRequestHandler } from 'express'
import type { Logger } from 'pino'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../errors/AppError.js'

interface BodyParserError extends Error {
  status?: number
  type?: string
}

function isMalformedJsonError(err: unknown): err is BodyParserError {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as BodyParserError).status === 400 &&
    'body' in err
  )
}

function isPayloadTooLargeError(err: unknown): err is BodyParserError {
  return (
    err instanceof Error &&
    'type' in err &&
    (err as BodyParserError).type === 'entity.too.large'
  )
}

export function createErrorHandler(
  logger: Logger,
  nodeEnv: AppEnv['NODE_ENV'],
): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err)
      return
    }

    const requestId = req.requestId ?? 'unknown'

    if (isMalformedJsonError(err)) {
      res.status(400).json({
        error: {
          code: 'MALFORMED_JSON',
          message: 'Request body contains malformed JSON.',
          requestId,
        },
      })
      return
    }

    if (isPayloadTooLargeError(err)) {
      res.status(413).json({
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the maximum allowed size.',
          requestId,
        },
      })
      return
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ requestId, code: err.code, err }, err.message)
      }
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          requestId,
        },
      })
      return
    }

    logger.error(
      {
        requestId,
        err: nodeEnv === 'production' ? undefined : err,
        errorName: err instanceof Error ? err.name : 'UnknownError',
      },
      'Unhandled server error',
    )

    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
        requestId,
      },
    })
  }
}
