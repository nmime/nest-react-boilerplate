import { PermanentFailure, RetryLater } from './job';

const firstDelayMs = 5000;
const maxDelayMs = 3_600_000;

/** 5 s after the first failure, doubling up to an hour, minus up to half of it so that jobs spread out. */
export function backoffMs(failures: number, random = Math.random()): number {
  const delay = Math.min(maxDelayMs, firstDelayMs * 2 ** (failures - 1));
  return Math.round(delay * (1 - random / 2));
}

/** The abort reason when a worker stops: the job goes back to the queue at once. */
export class WorkerStopping extends RetryLater {
  constructor() {
    super(0, 'The worker stopped before the job ended');
  }
}

/** The abort reason when another worker owns the job by now; there is nothing left to acknowledge. */
export class LeaseLost extends Error {
  override readonly name = 'LeaseLost';
}

export type Verdict =
  | { kind: 'dead'; error: Error }
  | { kind: 'retry'; error: Error; delayMs: number; countsAsAttempt: boolean }
  | { kind: 'abandon' };

/** What happens to a job whose run number `attempt` failed. */
export function verdictOn(failure: unknown, attempt: number, maxAttempts: number, random?: number): Verdict {
  const error = failure instanceof Error ? failure : new Error(String(failure));
  if (error instanceof LeaseLost) return { kind: 'abandon' };
  if (error instanceof RetryLater) {
    return { kind: 'retry', error, delayMs: Math.max(0, error.delayMs), countsAsAttempt: false };
  }
  if (error instanceof PermanentFailure || attempt >= maxAttempts) return { kind: 'dead', error };
  return { kind: 'retry', error, delayMs: backoffMs(attempt, random), countsAsAttempt: true };
}
