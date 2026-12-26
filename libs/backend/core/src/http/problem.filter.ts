import { type Problem, type ProblemCode, problemType } from '@app/contracts';
import { createTranslator, type Locale, type Translator } from '@app/i18n';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { AppError, conflict } from '../errors';
import en from '../i18n/en.json';
import ru from '../i18n/ru.json';
import { requestContext } from '../request-context';
import { localeOf } from './locale';

type Key = ProblemCode | `${ProblemCode}.detail`;
const source: Record<Key, string> = en;
const translators: Record<Locale, Translator<Key>> = {
  en: createTranslator('en', source),
  ru: createTranslator<Key>('ru', ru),
};

const codeByStatus: Partial<Record<number, ProblemCode>> = {
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'validation_failed',
  429: 'rate_limited',
  503: 'unavailable',
};

/** Postgres reports a unique violation as 23505; drivers and ORMs wrap it. */
function isUniqueViolation(error: unknown): boolean {
  for (let current = error, depth = 0; current instanceof Error && depth < 5; current = current.cause, depth += 1) {
    if (Reflect.get(current, 'code') === '23505') return true;
  }
  return false;
}

function toAppError(thrown: unknown): AppError {
  if (thrown instanceof AppError) return thrown;
  if (isUniqueViolation(thrown)) return conflict();
  if (!(thrown instanceof HttpException)) return new AppError('internal', 500);
  // Thrown by Nest and Fastify themselves. Their English texts echo input, so only the code goes out.
  const status = thrown.getStatus();
  return new AppError(codeByStatus[status] ?? (status < 500 ? 'bad_request' : 'internal'), status);
}

/** The complete answer to an error. */
export function renderProblem(error: AppError, request: FastifyRequest) {
  const translate = translators[localeOf(request)];
  // Middleware errors come with the bare Node request, refused URLs before the context exists.
  const requestId = requestContext.current()?.requestId ?? request.id;
  const body: Problem = {
    type: problemType(error.code),
    title: translate(error.code),
    status: error.status,
    detail: error.detail ?? translate(`${error.code}.detail`),
    code: error.code,
    requestId,
    ...(error.errors ? { errors: error.errors } : {}),
  };
  return { body, headers: { ...error.headers, 'x-request-id': requestId, 'content-type': 'application/problem+json' } };
}

/** Turns everything that is thrown into an RFC 9457 body; what the client may not know goes to the log. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemFilter.name);

  constructor(private readonly host: HttpAdapterHost) {}

  catch(thrown: unknown, host: ArgumentsHost): void {
    const adapter = this.host.httpAdapter;
    const reply: unknown = host.switchToHttp().getResponse();
    const error = toAppError(thrown);
    if (error.status >= 500) this.logger.error('Request failed', thrown);
    if (adapter.isHeadersSent(reply)) return;
    const { body, headers } = renderProblem(error, host.switchToHttp().getRequest<FastifyRequest>());
    for (const [name, value] of Object.entries(headers)) adapter.setHeader(reply, name, value);
    adapter.reply(reply, body, error.status);
  }
}
