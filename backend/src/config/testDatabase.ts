/**
 * Ensures test-database operations can ONLY target a local MySQL `afyacare_test`
 * database. Never echoes credentials or raw connection strings in error messages.
 */
export function assertSafeTestDatabase(rawUrl: string): void {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    throw new Error('TEST_DATABASE_URL is missing or empty.')
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(
      'TEST_DATABASE_URL is malformed. Expected a valid local mysql:// URL targeting afyacare_test.',
    )
  }

  if (parsed.protocol !== 'mysql:') {
    throw new Error('TEST_DATABASE_URL must use the mysql:// protocol.')
  }

  const host = parsed.hostname.toLowerCase()
  if (host !== 'localhost' && host !== '127.0.0.1') {
    throw new Error(
      'Refusing to run against a non-local host. Host must be localhost or 127.0.0.1.',
    )
  }

  const dbName = parsed.pathname.replace(/^\/+/, '')
  if (dbName !== 'afyacare_test') {
    throw new Error(
      'Refusing to run against any database other than "afyacare_test".',
    )
  }
}

/**
 * Reads and validates ONLY TEST_DATABASE_URL from the provided environment map.
 * Never falls back to DATABASE_URL and never exposes credentials in errors.
 */
export function resolveSafeTestDatabaseUrl(
  env: Record<string, string | undefined>,
): string {
  const testDatabaseUrl = env.TEST_DATABASE_URL?.trim()
  if (!testDatabaseUrl) {
    throw new Error(
      'TEST_DATABASE_URL is required (never falls back to DATABASE_URL). Configure TEST_DATABASE_URL pointing to local afyacare_test.',
    )
  }

  assertSafeTestDatabase(testDatabaseUrl)
  return testDatabaseUrl
}
