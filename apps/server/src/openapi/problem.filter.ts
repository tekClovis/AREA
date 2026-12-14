import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { DrizzleQueryError } from 'drizzle-orm';
import { ZodValidationException } from 'nestjs-zod';
import type { z } from 'zod';
import { safeError } from '../config/safe-error';
import {
  type Problem,
  PROBLEM_CONTENT_TYPE,
  PROBLEMS,
  ProblemException,
  type ProblemIssue,
  type ProblemType,
} from './problem.schemas';

// HttpExceptions without a §4 type of their own; any other status is a 500.
const TYPE_BY_STATUS: Partial<Record<number, ProblemType>> = {
  400: 'validation',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  413: 'payload-too-large',
  415: 'unsupported-media-type',
  429: 'rate-limited',
};

// RFC 6901 pointer into the request body, as a URI fragment.
export function toPointer(path: readonly PropertyKey[]): string {
  return [
    '#',
    ...path.map((key) => String(key).replace(/~/g, '~0').replace(/\//g, '~1')),
  ].join('/');
}

export function toIssue(issue: z.core.$ZodIssue): ProblemIssue {
  const { path, message, ...rest } = issue;
  // The rejected value is user data: never echo it back. A union's nested
  // issues (raw paths and messages) would break the pointer/code/detail shape.
  const params: Record<string, unknown> = { ...rest };
  delete params.input;
  delete params.errors;
  // Our own codes ride in a custom issue's params (`duplicate_node_id`, …): lift them.
  if (issue.code === 'custom') {
    delete params.params;
    Object.assign(params, issue.params);
  }
  return {
    pointer: toPointer(path),
    ...params,
    detail: message,
  } as ProblemIssue;
}

function problem(type: ProblemType, extra: Partial<Problem> = {}): Problem {
  const { status, title } = PROBLEMS[type];
  // problemSchema('validation') requires `errors`, even when there is no issue.
  const errors = type === 'validation' ? { errors: [] } : {};
  return { type: `/errors/${type}`, title, status, ...errors, ...extra };
}

function failedQuery(exception: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e = exception; e instanceof Error && !seen.has(e); e = e.cause) {
    if (e instanceof DrizzleQueryError) return true;
    seen.add(e);
  }
  return false;
}

// Matched on terminus's body, not the URL, so a query string or trailing slash cannot slip past it.
function failedHealthCheck(
  exception: unknown,
): exception is ServiceUnavailableException {
  if (!(exception instanceof ServiceUnavailableException)) return false;
  const body = exception.getResponse();
  return (
    typeof body === 'object' &&
    'status' in body &&
    (body.status === 'error' || body.status === 'shutting_down') &&
    'details' in body
  );
}

// Every 4xx/5xx as RFC 9457 problem details (docs/architecture/api.md §4).
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const { httpAdapter } = this.adapterHost;
    const response: unknown = host.switchToHttp().getResponse();

    // /api/health returns @nestjs/terminus's 503 body directly, not RFC 9457 (docs/architecture/api.md §2, §4).
    if (failedHealthCheck(exception)) {
      httpAdapter.reply(
        response,
        exception.getResponse(),
        exception.getStatus(),
      );
      return;
    }

    const body = this.toProblem(exception);
    if (body.status === 500) {
      // A failed query's message holds its bound parameters (emails, hashes): log codes only.
      if (failedQuery(exception))
        this.logger.error(safeError(exception), 'Database query failed');
      else this.logger.error(exception);
    }
    httpAdapter.setHeader(response, 'Content-Type', PROBLEM_CONTENT_TYPE);
    httpAdapter.reply(response, body, body.status);
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof ZodValidationException) {
      const error = exception.getZodError() as z.ZodError;
      return problem('validation', { errors: error.issues.map(toIssue) });
    }
    if (exception instanceof ProblemException) {
      return problem(
        exception.problemType,
        exception.detail === undefined ? {} : { detail: exception.detail },
      );
    }
    if (exception instanceof HttpException) {
      // Nest wraps express's body parser errors; the cause keeps the parser's `type`.
      const cause = exception.cause as { type?: unknown } | undefined;
      if (cause?.type === 'entity.parse.failed') {
        return problem('validation', {
          errors: [{ pointer: '#', code: 'invalid_json' }],
        });
      }
      const type = TYPE_BY_STATUS[exception.getStatus()];
      if (type) return problem(type);
    }
    return problem('internal');
  }
}
