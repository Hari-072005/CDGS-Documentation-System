import { type Request, type Response, type NextFunction } from 'express'
import { config } from '../config'
import { logger } from '../logger'

/**
 * Standard API error response shape.
 */
export interface ApiErrorResponse {
  success: false
  code?: string
  message: string
  errors: Array<{ path?: string; message: string }>
}

/**
 * Standard API success response shape.
 */
export interface ApiSuccessResponse<T = unknown> {
  success: true
  message: string
  data: T
}

/**
 * Custom error class that carries an HTTP status code.
 * Throw this anywhere in a route handler to trigger the centralized handler.
 */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly errors: Array<{ path?: string; message: string }> = [],
  ) {
    super(message)
    this.name = 'HttpError'
  }
}

/**
 * Centralized Express error-handling middleware.
 * Must be the last `app.use()` call in app.ts.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  // Attach error to response so pino-http logs the actual error instead of a synthetic 500 error
  res.err = err instanceof Error ? err : new Error(String(err))

  if (err instanceof HttpError) {
    logger.warn(
      { code: err.code, status: err.statusCode },
      err.message,
    )

    const body: ApiErrorResponse = {
      success: false,
      code: err.code,
      message: err.message,
      errors: err.errors,
    }

    res.status(err.statusCode).json(body)
    return
  }

  // Unexpected / programmer errors
  logger.error({ err }, 'Unhandled error')

  const errorMessage =
    !config.isProduction && err instanceof Error
      ? err.message
      : 'An unexpected error occurred.'

  const body: ApiErrorResponse = {
    success: false,
    message: errorMessage,
    errors: [],
  }

  res.status(500).json(body)
}
