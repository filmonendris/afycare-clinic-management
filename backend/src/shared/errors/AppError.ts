export class AppError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly isOperational: boolean

  constructor(params: {
    statusCode: number
    code: string
    message: string
    isOperational?: boolean
  }) {
    super(params.message)
    this.name = new.target.name
    this.statusCode = params.statusCode
    this.code = params.code
    this.isOperational = params.isOperational ?? true
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Invalid request.', code = 'BAD_REQUEST') {
    super({ statusCode: 400, code, message })
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required.', code = 'UNAUTHORIZED') {
    super({ statusCode: 401, code, message })
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action.',
    code = 'FORBIDDEN',
  ) {
    super({ statusCode: 403, code, message })
  }
}

export class NotFoundError extends AppError {
  constructor(
    message = 'The requested resource was not found.',
    code = 'NOT_FOUND',
  ) {
    super({ statusCode: 404, code, message })
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict.', code = 'CONFLICT') {
    super({ statusCode: 409, code, message })
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = 'Too many requests. Please try again later.',
    code = 'RATE_LIMIT_EXCEEDED',
  ) {
    super({ statusCode: 429, code, message })
  }
}
