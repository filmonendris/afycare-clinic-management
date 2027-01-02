import 'express-session'

declare module 'express-session' {
  interface SessionData {
    userId?: string
    csrfToken?: string
    createdAtMs?: number
    absoluteExpiresAtMs?: number
  }
}

declare global {
  namespace Express {
    interface Request {
      requestId: string
    }
  }
}

export {}
