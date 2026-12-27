import { describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'

describe('loadEnv', () => {
  it('applies safe defaults in development', () => {
    const env = loadEnv({ NODE_ENV: 'development' })

    expect(env.NODE_ENV).toBe('development')
    expect(env.PORT).toBe(5000)
    expect(env.allowedOrigins).toEqual(['http://localhost:5173'])
    expect(env.LOG_LEVEL).toBe('debug')
  })

  it('requires FRONTEND_URL in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(
      /FRONTEND_URL is required in production/,
    )
  })

  it('parses multiple comma-separated origins cleanly', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      FRONTEND_URL: 'https://app.example.org/ , https://admin.example.org',
    })

    expect(env.PORT).toBe(8080)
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
