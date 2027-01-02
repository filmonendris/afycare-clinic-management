import pino from 'pino'
import type { Logger } from 'pino'
import type { AppEnv } from './env.js'

const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'res.headers["set-cookie"]',
  'req.body',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.confirmPassword',
  '*.passwordHash',
  '*.hash',
  '*.salt',
  '*.derivedKey',
  '*.sessionSecret',
  '*.sessionId',
  '*.sid',
  '*.csrfToken',
  '*.token',
]

export function createLogger(env: Pick<AppEnv, 'LOG_LEVEL'>): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { service: 'afyacare-api' },
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    serializers: {
      req(req: {
        id?: string
        method?: string
        url?: string
        remoteAddress?: string
      }) {
        return {
          id: req.id,
          method: req.method,
          url: req.url,
          remoteAddress: req.remoteAddress,
        }
      },
      res(res: { statusCode?: number }) {
        return {
          statusCode: res.statusCode,
        }
      },
    },
  })
}
