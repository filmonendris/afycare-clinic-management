import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import type { AppEnv } from '../src/config/env.js'
import { createLogger } from '../src/config/logger.js'
import { createErrorHandler } from '../src/shared/middleware/errorHandler.js'
import { requestIdMiddleware } from '../src/shared/middleware/requestId.js'

function createTestEnv(overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    NODE_ENV: 'test',
    PORT: 5000,
    allowedOrigins: ['http://localhost:5173'],
    DATABASE_URL: undefined,
    SESSION_SECRET: 'test-session-secret-with-at-least-32-chars',
    COOKIE_SECURE: false,
    SESSION_IDLE_TIMEOUT_MS: 30 * 60 * 1000,
    SESSION_ABSOLUTE_TIMEOUT_MS: 8 * 60 * 60 * 1000,
    TRUST_PROXY: 0,
    LOG_LEVEL: 'silent',
    RATE_LIMIT_WINDOW_MS: 60_000,
    RATE_LIMIT_MAX: 100,
    ...overrides,
  }
}

function buildTestApp(overrides: Partial<AppEnv> = {}) {
  const env = createTestEnv(overrides)
  const logger = createLogger(env)
  return createApp({ env, logger })
}

describe('AfyaCare backend foundation', () => {
  it('GET /api/v1/health returns 200 with process status and security headers', async () => {
    const app = buildTestApp()

    const res = await request(app).get('/api/v1/health')

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
    expect(res.body.service).toBe('afyacare-api')
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false)
    expect(res.body).not.toHaveProperty('database')
    expect(res.headers['x-powered-by']).toBeUndefined()
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-request-id']).toBeDefined()
  })

  it('returns consistent 404 error envelope for unknown routes', async () => {
    const app = buildTestApp()

    const res = await request(app).get('/api/v1/does-not-exist')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested endpoint does not exist.',
        requestId: res.headers['x-request-id'],
      },
    })
  })

  it('returns 400 MALFORMED_JSON for invalid JSON request bodies', async () => {
    const app = buildTestApp()

    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken": ')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({
      error: {
        code: 'MALFORMED_JSON',
        message: 'Request body contains malformed JSON.',
        requestId: res.headers['x-request-id'],
      },
    })
  })

  it('returns 413 PAYLOAD_TOO_LARGE when JSON body exceeds limit', async () => {
    const app = buildTestApp()
    const oversizedPayload = JSON.stringify({ data: 'x'.repeat(120 * 1024) })

    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(oversizedPayload)

    expect(res.status).toBe(413)
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE')
    expect(res.body.error.requestId).toBe(res.headers['x-request-id'])
  })

  it('allows configured CORS origin and blocks disallowed origins', async () => {
    const app = buildTestApp({
      allowedOrigins: ['http://localhost:5173'],
    })

    const allowed = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173')

    expect(allowed.status).toBe(200)
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    )
    expect(allowed.headers['access-control-allow-credentials']).toBe('true')

    const blocked = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted.example')

    expect(blocked.status).toBe(403)
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined()
    expect(blocked.body).toEqual({
      error: {
        code: 'CORS_ORIGIN_DENIED',
        message: 'Origin not allowed by CORS.',
        requestId: blocked.headers['x-request-id'],
      },
    })
  })

  it('propagates valid X-Request-Id and replaces invalid ones', async () => {
    const app = buildTestApp()

    const propagated = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'clinic-req-0001')

    expect(propagated.status).toBe(200)
    expect(propagated.headers['x-request-id']).toBe('clinic-req-0001')

    const replaced = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'bad id with spaces')

    expect(replaced.status).toBe(200)
    expect(replaced.headers['x-request-id']).not.toBe('bad id with spaces')
    expect(replaced.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('enforces rate limiting with standard JSON error envelope', async () => {
    const app = buildTestApp({ RATE_LIMIT_MAX: 2, RATE_LIMIT_WINDOW_MS: 60_000 })

    const first = await request(app).get('/api/v1/health')
    const second = await request(app).get('/api/v1/health')
    const third = await request(app).get('/api/v1/health')

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(third.status).toBe(429)
    expect(third.body).toEqual({
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please try again later.',
        requestId: third.headers['x-request-id'],
      },
    })
  })

  it('hides internal error messages and stack traces on unhandled errors', async () => {
    const env = createTestEnv({ NODE_ENV: 'production' })
    const logger = createLogger(env)
    const app = express()

    app.use(requestIdMiddleware)
    app.get('/boom', () => {
      throw new Error('mysql://secret:password@internal-host/db')
    })
    app.use(createErrorHandler(logger, env.NODE_ENV))

    const res = await request(app).get('/boom')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
        requestId: res.headers['x-request-id'],
      },
    })
    expect(JSON.stringify(res.body)).not.toContain('mysql://')
    expect(JSON.stringify(res.body)).not.toContain('stack')
  })
})
