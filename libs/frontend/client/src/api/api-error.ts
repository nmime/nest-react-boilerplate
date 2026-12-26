import { type Problem, type ProblemCode, problemSchema } from '@app/contracts';

/** Failures the client itself reports, when there is no usable answer from the API. */
export type ApiErrorCode = ProblemCode | 'network' | 'timeout' | 'invalid_response';

interface ApiErrorDetails {
  status?: number;
  problem?: Problem;
  retryAfterMs?: number;
  cause?: unknown;
}

export class ApiError extends Error {
  override readonly name = 'ApiError';
  /** 0 when no answer arrived. */
  readonly status: number;
  readonly problem: Problem | null;
  readonly retryAfterMs: number | null;

  constructor(
    readonly code: ApiErrorCode,
    { status = 0, problem, retryAfterMs, cause }: ApiErrorDetails = {},
  ) {
    super(problem?.detail ?? problem?.title ?? code, { cause });
    this.status = status;
    this.problem = problem ?? null;
    this.retryAfterMs = retryAfterMs ?? null;
  }
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'unauthorized';
}

// Answers of proxies in front of the API carry no problem body. A bare 401 is on purpose not `unauthorized`:
// only the API itself may sign somebody out.
const codeByStatus: Partial<Record<number, ProblemCode>> = {
  404: 'not_found',
  413: 'payload_too_large',
  429: 'rate_limited',
  502: 'unavailable',
  503: 'unavailable',
  504: 'unavailable',
};

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

export function errorFromResponse(response: Response, text: string): ApiError {
  const { status } = response;
  const problem = problemSchema.safeParse(parseJson(text)).data;
  const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
  return new ApiError(problem?.code ?? codeByStatus[status] ?? 'internal', { status, problem, retryAfterMs });
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
