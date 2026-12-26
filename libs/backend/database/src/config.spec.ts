import { describe, expect, it } from 'vitest';
import { databaseConfig } from './config';

const load = (url: string) => databaseConfig.load({ NODE_ENV: 'production', DATABASE_URL: url }).DATABASE_URL;

describe('databaseConfig', () => {
  it('knows the local database in development only', () => {
    expect(databaseConfig.load({})).toEqual({
      DATABASE_URL: 'postgresql://app:app@localhost:55432/app',
      DATABASE_POOL_MAX: 10,
    });
    expect(() => databaseConfig.load({ NODE_ENV: 'production' })).toThrow('DATABASE_URL: is required');
  });

  it.each([
    'postgres://u:p@db/app',
    'postgresql://u:p@db:5432/app?sslmode=verify-full&sslrootcert=/ca.pem',
    'postgresql://u:p@db/app?sslmode=disable',
  ])('accepts %s', (url) => {
    expect(load(url)).toBe(url);
  });

  it.each([
    ['another protocol', 'mysql://u:s3cret@db/app'],
    ['no database name', 'postgresql://u:s3cret@db/'],
    ['a mistyped TLS mode', 'postgresql://u:s3cret@db/app?sslmode=verfy-full'],
    ['a TLS mode the driver reads differently', 'postgresql://u:s3cret@db/app?sslmode=prefer'],
  ])('refuses %s without repeating the password', (_, url) => {
    expect(() => load(url)).toThrow(/^(?!.*s3cret)[^]*DATABASE_URL: /);
  });
});
