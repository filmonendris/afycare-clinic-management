import { describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'

const VALID_PROD_SECRET = 'a'.repeat(32)

describe('loadEnv', () => {
  it('applies safe defaults in development', () => {
    const env = loadEnv({ NODE_ENV: 'development' })

    expect(env.NODE_ENV).toBe('development')
    expect(env.PORT).toBe(5000)
    expect(env.allowedOrigins).toEqual(['http://localhost:5173'])
    expect(env.COOKIE_SECURE).toBe(false)
    expect(env.SESSION_IDLE_TIMEOUT_MS).toBe(30 * 60 * 1000)
    expect(env.SESSION_ABSOLUTE_TIMEOUT_MS).toBe(8 * 60 * 60 * 1000)
    expect(env.TRUST_PROXY).toBe(0)
    expect(env.LOG_LEVEL).toBe('debug')
  })

  it('requires FRONTEND_URL and SESSION_SECRET in production', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', SESSION_SECRET: VALID_PROD_SECRET }),
    ).toThrow(/FRONTEND_URL is required in production/)

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://app.example.org',
      }),
    ).toThrow(/SESSION_SECRET is required in production/)
  })

  it('rejects short SESSION_SECRET without echoing secret value', () => {
    const shortSecret = 'too-short-secret-value'
    let message = ''
    try {
      loadEnv({ NODE_ENV: 'test', SESSION_SECRET: shortSecret })
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message).toMatch(/SESSION_SECRET must be at least 32 characters/)
    expect(message).not.toContain(shortSecret)
  })

  it('validates session timeout ordering and TRUST_PROXY bounds', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        SESSION_IDLE_TIMEOUT_MINUTES: '120',
        SESSION_ABSOLUTE_TIMEOUT_HOURS: '1',
      }),
    ).toThrow(/SESSION_ABSOLUTE_TIMEOUT_HOURS/)

    expect(() =>
      loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'true' }),
    ).toThrow(/TRUST_PROXY/)

    const env = loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '1' })
    expect(env.TRUST_PROXY).toBe(1)
  })

  it('rejects invalid COOKIE_SECURE values', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'test', COOKIE_SECURE: 'maybe' }),
    ).toThrow(/COOKIE_SECURE/)
  })

  it('parses multiple comma-separated origins cleanly', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      FRONTEND_URL: 'https://app.example.org/ , https://admin.example.org',
      SESSION_SECRET: VALID_PROD_SECRET,
    })

    expect(env.PORT).toBe(8080)
    expect(env.COOKIE_SECURE).toBe(true)
    expect(env.allowedOrigins).toEqual([
      'https://app.example.org',
      'https://admin.example.org',
    ])
    expect(env.LOG_LEVEL).toBe('info')
  })

  it('rejects invalid port without echoing raw env values', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'test', PORT: 'not-a-port' }),
    ).toThrow(/Invalid environment configuration for: PORT/)
  })
})
