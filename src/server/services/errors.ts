import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'AUTH_ERROR'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'

export class AppError extends Error {
  public readonly code: ErrorCode
  public readonly statusCode: number
  public readonly publicMessage: string
  public readonly fieldErrors?: Record<string, string[]>

  constructor(opts: {
    code: ErrorCode
    statusCode: number
    publicMessage: string
    fieldErrors?: Record<string, string[]>
    cause?: unknown
  }) {
    super(opts.publicMessage, { cause: opts.cause })
    this.name = new.target.name
    this.code = opts.code
    this.statusCode = opts.statusCode
    this.publicMessage = opts.publicMessage
    this.fieldErrors = opts.fieldErrors
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Invalid input', fieldErrors?: Record<string, string[]>) {
    super({
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      publicMessage: message,
      fieldErrors,
    })
  }
}

export class AuthError extends AppError {
  constructor(message = 'Authentication required') {
    super({
      code: 'AUTH_ERROR',
      statusCode: 401,
      publicMessage: message,
    })
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super({
      code: 'FORBIDDEN',
      statusCode: 403,
      publicMessage: message,
    })
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super({
      code: 'NOT_FOUND',
      statusCode: 404,
      publicMessage: message,
    })
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict') {
    super({
      code: 'CONFLICT',
      statusCode: 409,
      publicMessage: message,
    })
  }
}

export class RateLimitError extends AppError {
  public readonly retryAfterSeconds: number

  constructor(retryAfterSeconds: number, message = 'Too many requests. Please try again later.') {
    super({
      code: 'RATE_LIMITED',
      statusCode: 429,
      publicMessage: message,
    })
    this.retryAfterSeconds = Math.max(1, retryAfterSeconds)
  }
}

export interface SafeErrorPayload {
  status: number
  headers?: Record<string, string>
  body: {
    error: {
      code: ErrorCode
      message: string
      fieldErrors?: Record<string, string[]>
    }
  }
}

/**
 * Single mapper converting service/validation/unknown errors into safe HTTP payloads.
 * Internal errors never leak stack traces, SQL errors, or collection internals.
 */
export function toSafeHttpError(error: unknown): SafeErrorPayload {
  if (error instanceof RateLimitError) {
    return {
      status: error.statusCode,
      headers: { 'Retry-After': String(error.retryAfterSeconds) },
      body: {
        error: {
          code: error.code,
          message: error.publicMessage,
        },
      },
    }
  }

  if (error instanceof AppError) {
    return {
      status: error.statusCode,
      body: {
        error: {
          code: error.code,
          message: error.publicMessage,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        },
      },
    }
  }

  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {}
    for (const issue of error.issues) {
      const key = issue.path.join('.') || '_form'
      fieldErrors[key] ??= []
      fieldErrors[key].push(issue.message)
    }
    return {
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please correct the highlighted fields.',
          fieldErrors,
        },
      },
    }
  }

  return {
    status: 500,
    body: {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    },
  }
}

export function errorJsonResponse(error: unknown): NextResponse {
  const mapped = toSafeHttpError(error)
  return NextResponse.json(mapped.body, {
    status: mapped.status,
    headers: mapped.headers,
  })
}
