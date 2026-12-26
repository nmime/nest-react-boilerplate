import type { z } from 'zod';

export interface JobDefinition<S extends z.ZodType = z.ZodType> {
  /** `<lib>.<verb>`; stored with every job, so renaming it orphans the waiting ones. */
  readonly name: string;
  readonly schema: S;
  readonly maxAttempts: number;
  readonly timeoutMs: number;
  /** Stored with every job, too. */
  readonly bulk: boolean;
}

/**
 * Describes one kind of background work. The payload travels as JSON: keep it to ids and small values, and accept
 * the previous shape while old jobs may still wait.
 */
export function defineJob<S extends z.ZodType>({
  maxAttempts = 8,
  timeoutMs = 30_000,
  bulk = false,
  ...definition
}: {
  name: string;
  schema: S;
  /** Failed runs before the job is dead; 8 attempts take about ten minutes. */
  maxAttempts?: number;
  timeoutMs?: number;
  /** For work that comes by the thousand: it runs only while no other job is due, and never takes the last slot. */
  bulk?: boolean;
}): JobDefinition<S> {
  return { ...definition, maxAttempts, timeoutMs, bulk };
}

export interface JobContext {
  readonly id: string;
  /** 1 on the first run. */
  readonly attempt: number;
  /** Aborts on timeout, on shutdown and when another worker took the job over. Pass it to slow calls. */
  readonly signal: AbortSignal;
}

/**
 * Runs the jobs of one definition; list the class as a provider of a `XxxWorkerModule`. Delivery is at least once: a
 * worker can die after the work and before the acknowledgement, so `handle` MUST be idempotent.
 */
export abstract class JobHandler<Job extends JobDefinition = JobDefinition> {
  abstract readonly job: Job;
  abstract handle(payload: z.output<Job['schema']>, context: JobContext): Promise<void>;
  /** Called once the job is given up, before it is marked dead. Also at least once. */
  onDead?(payload: z.output<Job['schema']>, error: Error): Promise<void>;
}

/** Throw it to run again after `delayMs`, for example when a provider asks to wait. Does not count as an attempt. */
export class RetryLater extends Error {
  override readonly name = 'RetryLater';
  constructor(
    readonly delayMs: number,
    message = `Asked to retry in ${delayMs} ms`,
  ) {
    super(message);
  }
}

/** Throw it when no retry can succeed: the job is dead at once. */
export class PermanentFailure extends Error {
  override readonly name = 'PermanentFailure';
}

/** What will be stored, checked the way the worker will read it: after a trip through JSON. */
export function encodePayload<S extends z.ZodType>(job: JobDefinition<S>, payload: z.input<S>): string {
  const text = JSON.stringify(payload) ?? 'null';
  const result = job.schema.safeParse(JSON.parse(text));
  if (!result.success) throw new Error(`Invalid payload for job "${job.name}": ${fieldsOf(result.error)}`);
  return text;
}

export function decodePayload<S extends z.ZodType>(job: JobDefinition<S>, stored: unknown): z.output<S> {
  const result = job.schema.safeParse(stored);
  if (!result.success) throw new PermanentFailure(`The stored payload does not fit: ${fieldsOf(result.error)}`);
  return result.data;
}

/** Paths and reasons only; values may be secret. */
const fieldsOf = (error: z.ZodError) =>
  error.issues.map(({ path, message }) => `${path.join('.') || 'payload'}: ${message}`).join('; ');
