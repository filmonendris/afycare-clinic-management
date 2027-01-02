import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { ForbiddenError } from '../errors/AppError.js'

export const CSRF_HEADER_NAME = 'x-csrf-token'
const CSRF_TOKEN_BYTES = 32
const CSRF_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Generates a cryptographically secure, URL-safe CSRF synchronizer token.
 */
export function generateCsrfToken(): string {
  return randomBytes(CSRF_TOKEN_BYTES).toString('base64url')
}

/**
 * Returns the existing valid session-bound CSRF token or creates and binds a new one.
 */
export function ensureSessionCsrfToken(session: {
  csrfToken?: string
}): string {
  if (
    typeof session.csrfToken === 'string' &&
    CSRF_TOKEN_PATTERN.test(session.csrfToken)
  ) {
    return session.csrfToken
  }
  const token = generateCsrfToken()
  session.csrfToken = token
  return token
}

/**
 * Validates a provided CSRF token against the session-bound token using
 * constant-time comparison. Rejects missing, malformed, or mismatched tokens.
 */
export function isValidCsrfToken(
  expectedToken: unknown,
  providedToken: unknown,
): boolean {
  if (
    typeof expectedToken !== 'string' ||
    typeof providedToken !== 'string' ||
    !CSRF_TOKEN_PATTERN.test(expectedToken) ||
    !CSRF_TOKEN_PATTERN.test(providedToken)
  ) {
    return false
  }

  const expectedBuf = Buffer.from(expectedToken, 'utf8')
  const providedBuf = Buffer.from(providedToken, 'utf8')

  if (expectedBuf.length !== providedBuf.length) {
    return false
  }

  return timingSafeEqual(expectedBuf, providedBuf)
}

export function isSafeHttpMethod(method: string): boolean {
  return SAFE_HTTP_METHODS.has(method.toUpperCase())
}

/**
 * Validates an Origin header value against the exact allowed origin list.
 */
export function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigins: ReadonlyArray<string>,
): boolean {
  if (!origin) {
    return false
  }
  try {
    const normalized = new URL(origin).origin
    return allowedOrigins.includes(normalized)
  } catch {
    return false
  }
}

/**
 * Middleware enforcing session-bound synchronizer-token CSRF protection on
 * state-changing requests. Safe methods (GET, HEAD, OPTIONS) pass through.
 *
 * Defense model:
 * - Primary defense: mandatory session-bound `X-CSRF-Token` validated in constant time.
 * - Defense-in-depth: validates the `Origin` header against `allowedOrigins` when present.
 * - A missing `Origin` header NEVER bypasses mandatory CSRF token validation.
 * Fails closed when the session or token is missing or invalid.
 */
export function createCsrfMiddleware(allowedOrigins: ReadonlyArray<string>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (isSafeHttpMethod(req.method)) {
      next()
      return
    }

    const origin = req.header('origin')
    if (origin !== undefined && !isAllowedOrigin(origin, allowedOrigins)) {
      next(new ForbiddenError('Origin not allowed.', 'CSRF_ORIGIN_DENIED'))
      return
    }

    const expectedToken = req.session?.csrfToken
    const providedToken = req.header(CSRF_HEADER_NAME)

    if (!isValidCsrfToken(expectedToken, providedToken)) {
      next(
        new ForbiddenError(
          'Missing or invalid CSRF token.',
          'CSRF_TOKEN_INVALID',
        ),
      )
      return
    }

    next()
  }
}
