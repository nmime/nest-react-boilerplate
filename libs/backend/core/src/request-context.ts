import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export interface RequestInfo {
  readonly requestId: string;
  userId?: string;
}

const storage = new AsyncLocalStorage<RequestInfo>();
const outside = AsyncLocalStorage.snapshot();

/** Who and what the current work belongs to. The logger and outbound calls read it. */
export const requestContext = {
  current: () => storage.getStore(),
  run: <T>(info: RequestInfo, work: () => T): T => storage.run(info, work),
  /** Runs background work outside the calling request, its transaction and its trace, under an id of its own. */
  detached: <T>(work: () => T): T => outside(() => storage.run({ requestId: randomUUID() }, work)),
};

/** Keeps a caller's id when it is safe to log, so one id follows a request through several services. */
export const requestIdFrom = (header: unknown): string =>
  typeof header === 'string' && /^[\w.-]{8,128}$/.test(header) ? header : randomUUID();
