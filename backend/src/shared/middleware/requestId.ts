import { randomUUID } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'

const VALID_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/

/**
 * Propagates a validated incoming X-Request-Id header or generates a fresh UUID.
 * Rejecting malformed headers prevents log injection and oversized header abuse.
 */
export function requestIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('x-request-id')?.trim()
  const requestId =
    incoming && VALID_REQUEST_ID_PATTERN.test(incoming)
      ? incoming
      : randomUUID()

  req.requestId = requestId
  res.setHeader('X-Request-Id', requestId)
  next()
}
