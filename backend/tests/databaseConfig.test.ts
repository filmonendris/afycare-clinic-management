import { describe, expect, it } from 'vitest'
import {
  assertSafeTestDatabase,
  resolveSafeTestDatabaseUrl,
} from './helpers/testDbConfig.js'

describe('assertSafeTestDatabase', () => {
  it('allows localhost and 127.0.0.1 URLs targeting afyacare_test', () => {
    expect(() =>
      assertSafeTestDatabase(
        'mysql://afyacare_app:localpass@localhost:3306/afyacare_test',
      ),
    ).not.toThrow()

    expect(() =>
      assertSafeTestDatabase(
        'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_test',
      ),
    ).not.toThrow()
  })

  it('rejects empty or whitespace-only URLs', () => {
    expect(() => assertSafeTestDatabase('')).toThrow(/missing or empty/i)
    expect(() => assertSafeTestDatabase('   ')).toThrow(/missing or empty/i)
  })

  it('rejects afyacare_dev and other database names', () => {
    expect(() =>
      assertSafeTestDatabase(
        'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_dev',
      ),
    ).toThrow(/afyacare_test/)

    expect(() =>
      assertSafeTestDatabase(
        'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_test_extra',
      ),
    ).toThrow(/afyacare_test/)

    expect(() =>
      assertSafeTestDatabase('mysql://afyacare_app:localpass@127.0.0.1:3306/'),
    ).toThrow(/afyacare_test/)
  })

  it('rejects remote database hosts', () => {
    expect(() =>
      assertSafeTestDatabase(
        'mysql://afyacare_app:localpass@db.remote-clinic.org:3306/afyacare_test',
      ),
    ).toThrow(/localhost or 127\.0\.0\.1/)
  })

  it('rejects non-mysql protocols and malformed URLs without exposing passwords', () => {
    const secret = 'VerySecretTestPass999'

    let malformedError = ''
    try {
      assertSafeTestDatabase(`not-a-valid-url-${secret}`)
    } catch (err) {
      malformedError = err instanceof Error ? err.message : ''
    }
    expect(malformedError).toMatch(/malformed/i)
    expect(malformedError).not.toContain(secret)

    let devDbError = ''
    try {
      assertSafeTestDatabase(
        `mysql://afyacare_app:${secret}@127.0.0.1:3306/afyacare_dev`,
      )
    } catch (err) {
      devDbError = err instanceof Error ? err.message : ''
    }
    expect(devDbError).not.toContain(secret)

    let remoteError = ''
    try {
      assertSafeTestDatabase(
        `mysql://afyacare_app:${secret}@remote.host:3306/afyacare_test`,
      )
    } catch (err) {
      remoteError = err instanceof Error ? err.message : ''
    }
    expect(remoteError).not.toContain(secret)

    expect(() =>
      assertSafeTestDatabase(
        `postgresql://user:${secret}@localhost:5432/afyacare_test`,
      ),
    ).toThrow(/mysql:\/\//)
  })
})

describe('resolveSafeTestDatabaseUrl', () => {
  it('fails when TEST_DATABASE_URL is missing and never falls back to DATABASE_URL', () => {
    expect(() =>
      resolveSafeTestDatabaseUrl({
        DATABASE_URL:
          'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_dev',
      }),
    ).toThrow(/TEST_DATABASE_URL is required/)

    expect(() =>
      resolveSafeTestDatabaseUrl({
        TEST_DATABASE_URL: '   ',
        DATABASE_URL:
          'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_test',
      }),
    ).toThrow(/TEST_DATABASE_URL is required/)
  })

  it('returns the validated TEST_DATABASE_URL without touching DATABASE_URL', () => {
    const testUrl =
      'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_test'
    const result = resolveSafeTestDatabaseUrl({
      DATABASE_URL: 'mysql://afyacare_app:localpass@127.0.0.1:3306/afyacare_dev',
      TEST_DATABASE_URL: `  ${testUrl}  `,
    })
    expect(result).toBe(testUrl)
  })
})
