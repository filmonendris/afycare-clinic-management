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

const rawEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  FRONTEND_URL: z.string().optional(),
  DATABASE_URL: z.string().optional(),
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
  LOG_LEVEL: z.infer<typeof logLevelSchema>
  RATE_LIMIT_WINDOW_MS: number
  RATE_LIMIT_MAX: number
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

  const allowedOrigins = parseAllowedOrigins(FRONTEND_URL, NODE_ENV)
  const defaultLogLevel =
    NODE_ENV === 'test' ? 'silent' : NODE_ENV === 'production' ? 'info' : 'debug'

  return {
    NODE_ENV,
    PORT,
    allowedOrigins,
    DATABASE_URL: trimmedDbUrl,
    LOG_LEVEL: LOG_LEVEL ?? defaultLogLevel,
    RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX,
  }
}
