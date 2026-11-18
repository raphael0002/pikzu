import { STATUS_CODES } from 'node:http';
import { reportError } from '../observability/report.js';
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { InvalidOrderTransitionError } from '@pikzu/contracts';
import { Prisma } from '@pikzu/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodValidationException } from 'nestjs-zod';
import type { ZodError } from 'zod';

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code?: string;
  errors?: { path: string; message: string }[];
}

const problem = (status: number, extra: Partial<Problem> = {}): Problem => ({
  type: 'about:blank',
  title: STATUS_CODES[status] ?? 'Error',
  status,
  ...extra,
});

/** Maps any thrown value to an RFC 7807 problem. Never leaks internals for 5xx. */
export function toProblem(exception: unknown): Problem {
  if (exception instanceof ZodValidationException) {
    const error = exception.getZodError() as ZodError;
    return problem(400, {
      detail: 'Request validation failed',
      code: 'VALIDATION_FAILED',
      errors: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const body = exception.getResponse();
    if (typeof body === 'string') return problem(status, { detail: body });
    const { message, code } = body as { message?: string | string[]; code?: string };
    const detail = Array.isArray(message) ? message.join('; ') : message;
    return problem(status, {
      ...(detail && detail !== STATUS_CODES[status] ? { detail } : {}),
      ...(code ? { code } : {}),
    });
  }
  if (exception instanceof InvalidOrderTransitionError) {
    return problem(409, { detail: exception.message, code: 'INVALID_ORDER_TRANSITION' });
  }
  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002')
      return problem(409, { detail: 'Resource already exists', code: 'CONFLICT' });
    if (exception.code === 'P2025') return problem(404, { detail: 'Resource not found', code: 'NOT_FOUND' });
  }
  // Fastify and its plugins throw plain errors with a 4xx statusCode: rate limit (429), body too
  // large (413), bad content type (415). Keep their status; never their internals.
  const status = (exception as { statusCode?: unknown } | null)?.statusCode;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return problem(
      status,
      status === 429 ? { detail: 'Too many requests. Please wait a moment.', code: 'RATE_LIMITED' } : {},
    );
  }
  return problem(500);
}

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest>();
    const body = toProblem(exception);

    if (body.status >= 500)
      this.logger.error(exception, `Unhandled error on ${request.method} ${request.url}`);
    reportError(exception, { method: request.method, route: request.routeOptions?.url ?? request.url });

    void reply
      .status(body.status)
      .header('content-type', 'application/problem+json; charset=utf-8')
      .send({ ...body, instance: request.url, requestId: request.id });
  }
}
