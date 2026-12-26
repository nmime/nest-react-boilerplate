import { Logger } from '@nestjs/common';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigError } from './config';
import { AppLogger } from './logger';
import { requestContext } from './request-context';

describe('AppLogger', () => {
  const lines: Record<string, unknown>[] = [];
  const destination = { write: (line: string) => void lines.push(JSON.parse(line)) };
  beforeEach(() => {
    lines.length = 0;
    vi.stubEnv('LOG_LEVEL', 'info');
    Logger.overrideLogger(new AppLogger('api', destination));
  });
  afterAll(() => Logger.overrideLogger(false));

  it('writes text, context, fields and the current request', () => {
    requestContext.run({ requestId: 'request-1', userId: 'user-1' }, () => {
      new Logger('Mailer').warn('Slow', { ms: 5 });
    });
    new Logger('Mailer').debug('not at this level');
    expect(lines).toEqual([
      expect.objectContaining({
        app: 'api',
        level: 40,
        msg: 'Slow',
        context: 'Mailer',
        ms: 5,
        requestId: 'request-1',
        userId: 'user-1',
      }),
    ]);
  });

  it('writes an error with its causes but without its other properties', () => {
    const cause = Object.assign(new Error('connection refused'), { code: 'ECONNREFUSED' });
    new Logger('Mailer').error(
      'Failed',
      Object.assign(new Error('no mail', { cause }), { code: 'E1', query: 'x@y.z' }),
    );
    expect(lines[0]).toMatchObject({ msg: 'Failed', context: 'Mailer', err: { type: 'Error', code: 'E1' } });
    expect(JSON.stringify(lines[0])).toContain('connection refused');
    expect(JSON.stringify(lines[0])).not.toContain('x@y.z');
  });

  it('hides secrets by exact key and keeps similar keys', () => {
    new Logger('Auth').log('Sign-in', {
      password: 'p1',
      tokenCount: 3,
      headers: { cookie: 'c1' },
      a: { b: { token: 't1' } },
    });
    expect(lines[0]).toMatchObject({
      password: '[redacted]',
      tokenCount: 3,
      headers: { cookie: '[redacted]' },
      a: { b: { token: '[redacted]' } },
    });
  });

  it('refuses an unknown level', () => {
    vi.stubEnv('LOG_LEVEL', 'loud');
    expect(() => new AppLogger('api')).toThrow(ConfigError);
  });
});
