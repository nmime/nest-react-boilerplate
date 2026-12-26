import type { Problem, ProblemCode } from '@app/contracts';

interface AppErrorOptions {
  /** Shown to the client as it is, instead of the translated text of the code. */
  detail?: string;
  errors?: Problem['errors'];
  headers?: Record<string, string>;
  /** Logged, never sent. */
  cause?: unknown;
}

/** The one way to answer with an error: throw it anywhere below a route. */
export class AppError extends Error {
  override readonly name = 'AppError';
  readonly detail?: string;
  readonly errors?: Problem['errors'];
  readonly headers: Record<string, string>;

  constructor(
    readonly code: ProblemCode,
    readonly status: number,
    { detail, errors, headers = {}, cause }: AppErrorOptions = {},
  ) {
    super(detail ? `${code}: ${detail}` : code, { cause });
    this.detail = detail;
    this.errors = errors;
    this.headers = headers;
  }
}

export const badRequest = (detail?: string, code: ProblemCode = 'bad_request') => new AppError(code, 400, { detail });
export const unauthorized = (detail?: string, code: ProblemCode = 'unauthorized') =>
  new AppError(code, 401, { detail });
export const forbidden = (detail?: string, code: ProblemCode = 'forbidden') => new AppError(code, 403, { detail });
export const notFound = (detail?: string) => new AppError('not_found', 404, { detail });
export const conflict = (detail?: string, code: ProblemCode = 'conflict') => new AppError(code, 409, { detail });
export const tooManyRequests = (retryAfterMs: number) =>
  new AppError('rate_limited', 429, { headers: { 'retry-after': `${Math.max(1, Math.ceil(retryAfterMs / 1000))}` } });
export const unavailable = (detail?: string, cause?: unknown) => new AppError('unavailable', 503, { detail, cause });
