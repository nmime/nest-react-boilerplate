import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { decodePayload, defineJob, encodePayload, PermanentFailure } from './job';

const greet = defineJob({
  name: 'test.greet',
  schema: z.object({ to: z.string().min(1).toUpperCase(), times: z.number().default(1) }),
});

describe('job payload', () => {
  it('is stored as given and transformed once, when the worker reads it', () => {
    const stored = encodePayload(greet, { to: 'ann' });
    expect(stored).toBe('{"to":"ann"}');
    expect(decodePayload(greet, JSON.parse(stored))).toEqual({ to: 'ANN', times: 1 });
  });

  it('is refused before it is stored, without repeating its values', () => {
    const secretly = defineJob({ name: 'test.secret', schema: z.object({ token: z.string().max(3) }) });
    expect(() => encodePayload(secretly, { token: 'abcdef' })).toThrow(/test\.secret.*token: (?!.*abcdef)/);
  });

  it('is refused when JSON would change it', () => {
    const at = defineJob({ name: 'test.at', schema: z.object({ at: z.date() }) });
    expect(() => encodePayload(at, { at: new Date() })).toThrow('at:');
  });

  it('that no longer fits the schema is a permanent failure', () => {
    expect(() => decodePayload(greet, { to: 7 })).toThrow(PermanentFailure);
  });
});
