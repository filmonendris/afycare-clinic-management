import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import {
  createCsrfMiddleware,
  generateCsrfToken,
  isAllowedOrigin,
  isValidCsrfToken,
} from '../src/shared/middleware/csrf.js'
import { createErrorHandler } from '../src/shared/middleware/errorHandler.js'
import { requestIdMiddleware } from '../src/shared/middleware/requestId.js'
import { createLogger } from '../src/config/logger.js'

const ALLOWED_ORIGINS = ['http://localhost:5173']

function buildCsrfTestApp(sessionTokenByRequest?: string) {
  const app = express()
  const logger = createLogger({ LOG_LEVEL: 'silent' })

  app.use(requestIdMiddleware)
  app.use((req, _res, next) => {
    const sess: { csrfToken?: string } = {}
    if (sessionTokenByRequest) {
      sess.csrfToken = sessionTokenByRequest
    }
    req.session = sess as typeof req.session
    next()
  })
  app.use(createCsrfMiddleware(ALLOWED_ORIGINS))
  app.get('/safe', (_req, res) => {
    res.status(200).json({ ok: true })
  })
  app.post('/mutate', (_req, res) => {
    res.status(200).json({ ok: true })
  })
  app.use(createErrorHandler(logger, 'test'))
  return app
}

describe('CSRF protection', () => {
  it('allows safe HTTP methods without a CSRF token', async () => {
    const app = buildCsrfTestApp()
    const res = await request(app).get('/safe')
    expect(res.status).toBe(200)
  })

  it('allows a state-changing request with a matching session-bound token', async () => {
    const token = generateCsrfToken()
    const app = buildCsrfTestApp(token)

    const res = await request(app)
      .post('/mutate')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', token)

    expect(res.status).toBe(200)
  })

  it('rejects missing, invalid, malformed, and cross-session tokens', async () => {
    const sessionToken = generateCsrfToken()
    const otherSessionToken = generateCsrfToken()
    const app = buildCsrfTestApp(sessionToken)

    const missing = await request(app).post('/mutate')
    expect(missing.status).toBe(403)
    expect(missing.body.error.code).toBe('CSRF_TOKEN_INVALID')

    const otherSession = await request(app)
      .post('/mutate')
      .set('X-CSRF-Token', otherSessionToken)
    expect(otherSession.status).toBe(403)
    expect(otherSession.body.error.code).toBe('CSRF_TOKEN_INVALID')

    const malformed = await request(app)
      .post('/mutate')
      .set('X-CSRF-Token', 'short-bad-token')
    expect(malformed.status).toBe(403)
    expect(malformed.body.error.code).toBe('CSRF_TOKEN_INVALID')
  })

  it('rejects disallowed Origin headers on state-changing requests', async () => {
    const token = generateCsrfToken()
    const app = buildCsrfTestApp(token)

    const res = await request(app)
      .post('/mutate')
      .set('Origin', 'https://attacker.example')
      .set('X-CSRF-Token', token)

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('CSRF_ORIGIN_DENIED')
  })

  it('validates token and origin helpers safely', () => {
    const token = generateCsrfToken()
    expect(isValidCsrfToken(token, token)).toBe(true)
    expect(isValidCsrfToken(undefined, token)).toBe(false)
    expect(isValidCsrfToken(token, 'malformed')).toBe(false)
    expect(isAllowedOrigin('http://localhost:5173', ALLOWED_ORIGINS)).toBe(true)
    expect(isAllowedOrigin('https://evil.example', ALLOWED_ORIGINS)).toBe(false)
    expect(isAllowedOrigin('not-a-url', ALLOWED_ORIGINS)).toBe(false)
  })
})
