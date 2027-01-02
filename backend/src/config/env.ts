import { z } from 'zod'

const nodeEnvSchema = z.enum(['development', 'test', 'production'])
const logLevelSchema = z.enum([
  'fatal',
  'error',
  'warn',
  'info',
  'debug',
  'trace',
  'silent',
])

const MIN_SESSION_SECRET_LENGTH = 32
const DEFAULT_SESSION_IDLE_TIMEOUT_MINUTES = 30
const DEFAULT_SESSION_ABSOLUTE_TIMEOUT_HOURS = 8

const rawEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  FRONTEND_URL: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  COOKIE_SECURE: z.string().optional(),
  SESSION_IDLE_TIMEOUT_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 60)
    .default(DEFAULT_SESSION_IDLE_TIMEOUT_MINUTES),
  SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 7)
    .default(DEFAULT_SESSION_ABSOLUTE_TIMEOUT_HOURS),
  TRUST_PROXY: z.string().optional(),
  LOG_LEVEL: logLevelSchema.optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
})

export interface AppEnv {
  NODE_ENV: z.infer<typeof nodeEnvSchema>
  PORT: number
  allowedOrigins: ReadonlyArray<string>
  DATABASE_URL: string | undefined
  SESSION_SECRET: string | undefined
  COOKIE_SECURE: boolean
  SESSION_IDLE_TIMEOUT_MS: number
  SESSION_ABSOLUTE_TIMEOUT_MS: number
  /** Number of trusted reverse-proxy hops (0 = disabled). Never unrestricted `true`. */
  TRUST_PROXY: number
  LOG_LEVEL: z.infer<typeof logLevelSchema>
  RATE_LIMIT_WINDOW_MS: number
  RATE_LIMIT_MAX: number
}

function parseBooleanEnv(
  raw: string | undefined,
  defaultValue: boolean,
  keyName: string,
): boolean {
  const value = raw?.trim().toLowerCase()
  if (!value) {
    return defaultValue
  }
  if (value === 'true') {
    return true
  }
  if (value === 'false') {
    return false
  }
  throw new Error(
    `Invalid environment configuration for: ${keyName} (expected "true" or "false")`,
  )
}

function parseTrustProxy(raw: string | undefined): number {
  const value = raw?.trim().toLowerCase()
  if (!value || value === 'false' || value === '0') {
    return 0
  }
  if (!/^[1-5]$/.test(value)) {
    throw new Error(
      'Invalid environment configuration for: TRUST_PROXY (expected "false" or an integer from 0 to 5)',
    )
  }
  return Number(value)
}

function parseSessionSecret(
  raw: string | undefined,
  nodeEnv: z.infer<typeof nodeEnvSchema>,
): string | undefined {
  const value = raw?.trim()
  if (!value) {
    if (nodeEnv === 'production') {
      throw new Error(
        'Invalid environment configuration: SESSION_SECRET is required in production',
      )
    }
    return undefined
  }
  if (value.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(
      `Invalid environment configuration: SESSION_SECRET must be at least ${MIN_SESSION_SECRET_LENGTH} characters`,
    )
  }
  return value
}

function parseAllowedOrigins(
  rawFrontendUrl: string | undefined,
  nodeEnv: z.infer<typeof nodeEnvSchema>,
): ReadonlyArray<string> {
  const value = rawFrontendUrl?.trim()

  if (!value) {
    if (nodeEnv === 'production') {
      throw new Error(
        'Invalid environment configuration: FRONTEND_URL is required in production',
      )
    }
    return ['http://localhost:5173']
  }

  const origins = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)

  if (origins.length === 0) {
    throw new Error(
      'Invalid environment configuration: FRONTEND_URL must contain at least one valid origin',
    )
  }

  for (const origin of origins) {
    const parsed = z.url().safeParse(origin)
    if (!parsed.success) {
      throw new Error(
        'Invalid environment configuration: FRONTEND_URL contains an invalid URL',
      )
    }
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(
        'Invalid environment configuration: FRONTEND_URL must use http or https',
      )
    }
  }

  return origins.map((origin) => new URL(origin).origin)
}

/**
 * Validates process environment variables without exposing secret values in errors.
 */
export function loadEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): AppEnv {
  const parsed = rawEnvSchema.safeParse(rawEnv)

  if (!parsed.success) {
    const invalidKeys = parsed.error.issues
      .map((issue) => issue.path.join('.') || 'unknown')
      .join(', ')
    throw new Error(`Invalid environment configuration for: ${invalidKeys}`)
  }

  const {
    NODE_ENV,
    PORT,
    FRONTEND_URL,
    DATABASE_URL,
    SESSION_SECRET,
    COOKIE_SECURE,
    SESSION_IDLE_TIMEOUT_MINUTES,
    SESSION_ABSOLUTE_TIMEOUT_HOURS,
    TRUST_PROXY,
    LOG_LEVEL,
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX,
  } = parsed.data

  const trimmedDbUrl = DATABASE_URL?.trim() || undefined
  if (trimmedDbUrl) {
    const validDbUrl = z.url().safeParse(trimmedDbUrl)
    if (!validDbUrl.success || !trimmedDbUrl.startsWith('mysql://')) {
      throw new Error(
        'Invalid environment configuration: DATABASE_URL must be a valid mysql:// URL',
      )
    }
  }

  const idleTimeoutMs = SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000
  const absoluteTimeoutMs = SESSION_ABSOLUTE_TIMEOUT_HOURS * 60 * 60 * 1000
  if (absoluteTimeoutMs < idleTimeoutMs) {
    throw new Error(
      'Invalid environment configuration: SESSION_ABSOLUTE_TIMEOUT_HOURS must be greater than or equal to SESSION_IDLE_TIMEOUT_MINUTES',
    )
  }

  const allowedOrigins = parseAllowedOrigins(FRONTEND_URL, NODE_ENV)
  const sessionSecret = parseSessionSecret(SESSION_SECRET, NODE_ENV)
  const cookieSecure = parseBooleanEnv(
    COOKIE_SECURE,
    NODE_ENV === 'production',
    'COOKIE_SECURE',
  )
  const trustProxy = parseTrustProxy(TRUST_PROXY)
  const defaultLogLevel =
    NODE_ENV === 'test' ? 'silent' : NODE_ENV === 'production' ? 'info' : 'debug'

  return {
    NODE_ENV,
    PORT,
    allowedOrigins,
    DATABASE_URL: trimmedDbUrl,
    SESSION_SECRET: sessionSecret,
    COOKIE_SECURE: cookieSecure,
    SESSION_IDLE_TIMEOUT_MS: idleTimeoutMs,
    SESSION_ABSOLUTE_TIMEOUT_MS: absoluteTimeoutMs,
    TRUST_PROXY: trustProxy,
    LOG_LEVEL: LOG_LEVEL ?? defaultLogLevel,
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX,
  }
}
