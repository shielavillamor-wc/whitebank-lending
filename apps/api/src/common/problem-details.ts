import {
  ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException, HttpStatus, Logger,
  ValidationError, ValidationPipe,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface FieldError { field: string; message: string }

/** 400 carrying per-field errors, raised by the global ValidationPipe. */
export class ValidationFailedException extends BadRequestException {
  constructor(readonly errors: FieldError[]) {
    super('One or more fields are invalid.');
  }
}

const SLUGS: Record<number, [string, string]> = {
  400: ['bad-request', 'Bad request'],
  401: ['unauthenticated', 'Authentication required'],
  403: ['forbidden', 'Forbidden'],
  404: ['not-found', 'Not found'],
  409: ['conflict', 'Conflict'],
  422: ['unprocessable', 'Unprocessable request'],
  429: ['too-many-requests', 'Too many requests'],
  500: ['internal-error', 'Internal server error'],
};
const TYPE_BASE = 'https://whitebank.local/problems/';

export interface ProblemBody {
  type: string; title: string; status: number; detail: string; instance: string; errors?: FieldError[];
}

export function problemFor(status: number, detail: string, instance: string, slug?: string): ProblemBody {
  const [defSlug, title] = SLUGS[status] ?? (status >= 500 ? SLUGS[500] : SLUGS[400]);
  return { type: TYPE_BASE + (slug ?? defSlug), title, status, detail, instance };
}

function detailOf(e: HttpException): string {
  const r = e.getResponse();
  if (typeof r === 'string') return r;
  const msg = (r as { message?: unknown }).message;
  if (Array.isArray(msg)) return msg.join('; ');
  if (typeof msg === 'string') return msg;
  return e.message;
}

/** Maps every error to RFC 9457 application/problem+json (design D5). Never leaks internals. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ProblemDetails');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const instance = req.originalUrl ?? req.url;
    let body: ProblemBody;

    if (exception instanceof ValidationFailedException) {
      body = { ...problemFor(400, 'One or more fields are invalid.', instance, 'validation-error'), errors: exception.errors };
    } else if (exception instanceof HttpException) {
      body = problemFor(exception.getStatus(), detailOf(exception), instance);
    } else if (isBodyParseError(exception)) {
      body = problemFor(400, 'Request body is not valid JSON.', instance);
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      body = problemFor(HttpStatus.INTERNAL_SERVER_ERROR, 'An unexpected error occurred. Please try again.', instance);
    }
    res.status(body.status).type('application/problem+json').send(JSON.stringify(body));
  }
}

function isBodyParseError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { type?: string }).type === 'entity.parse.failed';
}

export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = Object.values(e.constraints ?? {}).map((message) => ({ field, message }));
    return [...own, ...flattenValidationErrors(e.children ?? [], field)];
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => new ValidationFailedException(flattenValidationErrors(errors)),
  });
}
