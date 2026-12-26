import type { Endpoint, OutputOf, RequestOf } from '@app/contracts';
import type { Locale } from '@app/i18n';
import { ApiError, errorFromResponse, isUnauthorized, parseJson } from './api-error';

/** The request of an endpoint; may be left out when nothing in it is required. */
export type VariablesOf<E extends Endpoint> = RequestOf<E> | (Record<never, never> extends RequestOf<E> ? void : never);

export interface ApiClientOptions {
  /** Origin of the API; empty means the same origin. */
  baseUrl?: string;
  /** Read for every request, because the language can change. */
  locale: () => Locale;
  /** Called when the API answers that there is no valid session. */
  onUnauthorized?: (endpoint: Endpoint) => void;
  timeoutMs?: number;
}

export interface ApiClient {
  /** Throws ApiError, or the abort reason when `signal` was aborted. */
  call<E extends Endpoint>(
    endpoint: E,
    request: VariablesOf<E>,
    options?: { signal?: AbortSignal },
  ): Promise<OutputOf<E>>;
}

interface RequestParts {
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

function buildPath(path: string, params: Record<string, unknown> = {}): string {
  return path.replace(/:(\w+)/g, (_, name: string) => {
    const value = String(params[name] ?? '');
    // An empty or dot segment would address a different endpoint once the URL is normalised.
    if (/^\.{0,2}$/.test(value)) throw new TypeError(`Invalid path parameter "${name}" for ${path}`);
    return encodeURIComponent(value);
  });
}

function buildQuery(query: Record<string, unknown> = {}): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null) search.append(name, String(item));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

// Not crypto.randomUUID: it is missing in older webviews and on plain http.
function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Runs fetch and reads the whole body within the limit. AbortSignal.any and .timeout are missing in older webviews. */
async function fetchText(url: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { response, text: await response.text() };
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new ApiError(timedOut ? 'timeout' : 'network', { cause });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function createApiClient({
  baseUrl = '',
  locale,
  onUnauthorized,
  timeoutMs = 15_000,
}: ApiClientOptions): ApiClient {
  async function send(endpoint: Endpoint, { params, query, body }: RequestParts, signal?: AbortSignal) {
    const { method, path, schemas } = endpoint;
    const headers = new Headers({
      accept: 'application/json',
      'accept-language': locale(),
      'x-request-id': newRequestId(),
    });
    if (schemas.body) headers.set('content-type', 'application/json');
    const { response, text } = await fetchText(
      `${baseUrl}${buildPath(path, params)}${buildQuery(query)}`,
      // A body whose fields are all optional may be left out, but the API still expects an object.
      { method, headers, credentials: 'include', body: schemas.body ? JSON.stringify(body ?? {}) : undefined },
      timeoutMs,
      signal,
    );
    if (!response.ok) {
      const error = errorFromResponse(response, text);
      if (isUnauthorized(error)) onUnauthorized?.(endpoint);
      throw error;
    }
    if (response.status === 204 && !schemas.response) return undefined;
    const result = parseJson(text);
    // Typically the index.html of a proxy that does not know the API path.
    if (result === undefined) throw new ApiError('invalid_response', { status: response.status });
    return schemas.response ? result : undefined;
  }

  return {
    // The API encodes every answer with the response schema, so the body is what the endpoint declares. Checking it
    // again here would break open pages as soon as a newer API adds an enum value.
    call: <E extends Endpoint>(endpoint: E, request: VariablesOf<E>, options: { signal?: AbortSignal } = {}) =>
      send(endpoint, request ?? {}, options.signal) as Promise<OutputOf<E>>,
  };
}
