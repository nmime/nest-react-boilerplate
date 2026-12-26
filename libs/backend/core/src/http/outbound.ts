import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import type { z } from 'zod';
import { requestContext } from '../request-context';

/**
 * Node gives each address of a host 250 ms before it tries the next one. Slower hosts then fail for good when
 * the machine has no IPv6 route.
 */
export const raiseConnectAttemptTimeout = () => setDefaultAutoSelectFamilyAttemptTimeout(4000);

interface OutboundRequest<T> {
  schema: z.ZodType<T>;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  /** Sent as JSON; URLSearchParams as a form. */
  body?: unknown;
  /** For everything together, the body included. Default 10 s. */
  timeoutMs?: number;
  /** Default 1 MiB. */
  maxBytes?: number;
  signal?: AbortSignal;
}

/** The other side did not give a usable answer. `status` is missing when there was no answer at all. */
export class OutboundError extends Error {
  override readonly name = 'OutboundError';

  constructor(
    message: string,
    readonly status?: number,
    /** The parsed JSON of an error answer, if it was JSON. */
    readonly body?: unknown,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** One bounded JSON request to another service. Messages name only the host: paths and queries may hold secrets. */
export async function fetchJson<T>(url: string | URL, request: OutboundRequest<T>): Promise<T> {
  const { schema, method = 'GET', headers, body, timeoutMs = 10_000, maxBytes = 1024 * 1024, signal } = request;
  const label = `${method} ${new URL(url).host}`;
  const isForm = body instanceof URLSearchParams;
  const requestId = requestContext.current()?.requestId;
  const deadline = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined || isForm ? {} : { 'content-type': 'application/json' }),
        ...(requestId ? { 'x-request-id': requestId } : {}),
        ...headers,
      },
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
      redirect: 'error',
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    });
    text = await readLimited(response, maxBytes);
  } catch (cause) {
    if (cause instanceof OutboundError) throw cause;
    const reason = deadline.aborted ? `no complete answer in ${timeoutMs} ms` : 'no answer';
    throw new OutboundError(`${label}: ${reason}`, undefined, undefined, { cause });
  }
  const json = parseJson(text);
  if (!response.ok) throw new OutboundError(`${label}: status ${response.status}`, response.status, json);
  const result = schema.safeParse(json);
  if (result.success) return result.data;
  throw new OutboundError(`${label}: unexpected answer`, response.status, undefined, { cause: result.error });
}

async function readLimited(response: Response, maxBytes: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the download.
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new OutboundError(`Answer is larger than ${maxBytes} bytes`, response.status);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
