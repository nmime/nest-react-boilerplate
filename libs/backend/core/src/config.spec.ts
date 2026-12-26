import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { csv, defineConfig, flag, isHardened, secret } from './config';

const developmentSecret = 'development-only-secret-0123456789';
const config = defineConfig('sample', (mode) => ({
  SIGNING_SECRET: secret(developmentSecret, mode),
  SAMPLE_URL: mode.hardened ? z.url() : z.url().default('http://localhost'),
  SAMPLE_ON: flag().default(false),
  SAMPLE_LIST: csv(),
}));

describe('defineConfig', () => {
  it('uses development defaults and treats blank as unset', () => {
    const value = config.load({ SAMPLE_URL: '', SAMPLE_ON: ' ', SIGNING_SECRET: '' });
    expect(value).toEqual({
      SIGNING_SECRET: developmentSecret,
      SAMPLE_URL: 'http://localhost',
      SAMPLE_ON: false,
      SAMPLE_LIST: [],
    });
    expect(Object.isFrozen(value)).toBe(true);
  });

  it('reads flags and lists', () => {
    const value = config.load({ SAMPLE_ON: '1', SAMPLE_LIST: ' a, b ,,' });
    expect(value).toMatchObject({ SAMPLE_ON: true, SAMPLE_LIST: ['a', 'b'] });
  });

  it('lists every problem at once without printing values', () => {
    const load = () => config.load({ NODE_ENV: 'staging', SIGNING_SECRET: 'too-short', SAMPLE_ON: 'maybe' });
    expect(load).toThrow(
      [
        'Invalid environment for "sample":',
        '  SIGNING_SECRET: must have at least 32 characters',
        '  SAMPLE_URL: is required but not set',
        '  SAMPLE_ON: must be true or false',
      ].join('\n'),
    );
  });

  it('refuses the published development secret outside development', () => {
    const env = { NODE_ENV: 'production', SAMPLE_URL: 'https://example.com' };
    expect(() => config.load({ ...env, SIGNING_SECRET: developmentSecret })).toThrow(
      'must not be the development value',
    );
    expect(config.load({ ...env, SIGNING_SECRET: 'x'.repeat(32) }).SIGNING_SECRET).toHaveLength(32);
  });

  it.each([
    [undefined, false],
    ['', false],
    ['development', false],
    ['test', false],
    ['staging', true],
    ['production', true],
    ['prod', true],
  ])('NODE_ENV %s is hardened: %s', (NODE_ENV, hardened) => {
    expect(isHardened({ NODE_ENV })).toBe(hardened);
  });
});
