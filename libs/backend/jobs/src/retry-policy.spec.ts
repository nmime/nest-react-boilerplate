import { describe, expect, it } from 'vitest';
import { PermanentFailure, RetryLater } from './job';
import { backoffMs, LeaseLost, verdictOn, WorkerStopping } from './retry-policy';

describe('backoffMs', () => {
  it('doubles from 5 seconds up to an hour', () => {
    expect([1, 2, 3, 10, 11, 1000].map((failures) => backoffMs(failures, 0))).toEqual([
      5000, 10_000, 20_000, 2_560_000, 3_600_000, 3_600_000,
    ]);
  });

  it('takes off at most half as jitter', () => {
    expect(backoffMs(1, 0.9)).toBe(2750);
    expect(backoffMs(20, 0.5)).toBe(2_700_000);
  });
});

describe('verdictOn', () => {
  const failure = new Error('boom');

  it('retries with backoff until the last attempt failed', () => {
    expect(verdictOn(failure, 2, 3, 0)).toEqual({
      kind: 'retry',
      error: failure,
      delayMs: 10_000,
      countsAsAttempt: true,
    });
    expect(verdictOn(failure, 3, 3)).toEqual({ kind: 'dead', error: failure });
  });

  it('gives up at once on a permanent failure', () => {
    expect(verdictOn(new PermanentFailure('gone'), 1, 8).kind).toBe('dead');
  });

  it('waits as long as asked without using up an attempt, also on the last one', () => {
    expect(verdictOn(new RetryLater(90_000), 8, 8)).toMatchObject({
      kind: 'retry',
      delayMs: 90_000,
      countsAsAttempt: false,
    });
  });

  it('hands the job of a stopping worker back at once', () => {
    expect(verdictOn(new WorkerStopping(), 8, 8)).toMatchObject({ kind: 'retry', delayMs: 0, countsAsAttempt: false });
  });

  it('leaves a job alone whose lease belongs to another worker', () => {
    expect(verdictOn(new LeaseLost(), 1, 8)).toEqual({ kind: 'abandon' });
  });

  it('copes with thrown values that are not errors', () => {
    expect(verdictOn('text', 1, 1)).toMatchObject({ kind: 'dead', error: new Error('text') });
  });
});
