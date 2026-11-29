import {
  ArgumentsHost, BadRequestException, Catch, ExceptionFilter, HttpException, HttpStatus, Logger,
  ValidationError, ValidationPipe,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';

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
  413: ['payload-too-large', 'Payload too large'],
  415: ['unsupported-media-type', 'Unsupported media type'],
  422: ['unprocessable', 'Unprocessable request'],
  429: ['too-many-requests', 'Too many requests'],
  500: ['internal-error', 'Internal server error'],
  503: ['service-unavailable', 'Service unavailable'],
};
const TYPE_BASE = 'https://whitebank.local/problems/';

export interface ProblemBody {
  type: string; title: string; status: number; detail: string; instance: string; errors?: FieldError[];
}

export function problemFor(status: number, detail: string, instance: string, slug?: string): ProblemBody {
  const known = SLUGS[status];
  const defSlug = known?.[0] ?? (status >= 500 ? SLUGS[500][0] : SLUGS[400][0]);
  const title = known?.[1] ?? STATUS_CODES[status] ?? (status >= 500 ? SLUGS[500][1] : SLUGS[400][1]);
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
    } else if (isClientHttpError(exception)) {
      body = problemFor(exception.status, bodyErrorDetail(exception), instance);
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      body = problemFor(HttpStatus.INTERNAL_SERVER_ERROR, 'An unexpected error occurred. Please try again.', instance);
    }
    res.status(body.status).type('application/problem+json').send(JSON.stringify(body));
  }
}

interface ClientHttpError { status: number; expose: boolean; type?: string }

/** http-errors raised by body-parser/raw-body before a handler runs (bad JSON, too large, bad encoding). */
function isClientHttpError(e: unknown): e is ClientHttpError {
  if (typeof e !== 'object' || e === null) return false;
  const { status, expose } = e as Partial<ClientHttpError>;
  return expose === true && typeof status === 'number' && status >= 400 && status < 500;
}

const BODY_ERROR_DETAILS: Record<string, string> = {
  'entity.parse.failed': 'Request body is not valid JSON.',
  'entity.too.large': 'Request body is too large.',
  'encoding.unsupported': 'Request body encoding is not supported.',
  'charset.unsupported': 'Request body charset is not supported.',
  'request.aborted': 'The request was aborted before the body was received.',
};

function bodyErrorDetail(e: ClientHttpError): string {
  return BODY_ERROR_DETAILS[e.type ?? ''] ?? 'The request could not be processed.';
}

export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  const all = errors.flatMap((e): FieldError[] => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = Object.values(e.constraints ?? {}).map((message) => ({ field, message }));
    return [...own, ...flattenValidationErrors(e.children ?? [], field)];
  });
  // Several validators can share one readable message; report each field-message pair once.
  const seen = new Set<string>();
  return all.filter((f) => {
    const key = `${f.field}\u0000${f.message}`;
    return seen.has(key) ? false : (seen.add(key), true);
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
