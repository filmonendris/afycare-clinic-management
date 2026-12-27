import type { NextFunction, Request, Response } from 'express'
import { NotFoundError } from '../errors/AppError.js'

export function notFoundHandler(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  next(new NotFoundError('The requested endpoint does not exist.', 'NOT_FOUND'))
}
