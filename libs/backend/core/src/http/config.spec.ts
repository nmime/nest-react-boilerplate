import { describe, expect, it } from 'vitest';
import { httpConfig } from './config';

describe('httpConfig', () => {
  it('trusts private networks and drains only when hardened', () => {
    const privateNetworks = ['loopback', 'linklocal', 'uniquelocal'];
    expect(httpConfig.load({})).toEqual({
      HOST: 'localhost',
      CORS_ORIGINS: [],
      TRUST_PROXY: privateNetworks,
      SHUTDOWN_DRAIN_MS: 0,
    });
    expect(httpConfig.load({ NODE_ENV: 'staging' }).SHUTDOWN_DRAIN_MS).toBe(5000);
  });

  it('accepts addresses and ranges', () => {
    const { TRUST_PROXY } = httpConfig.load({ TRUST_PROXY: '10.0.0.0/8, 192.0.2.1, fd00::/8, loopback' });
    expect(TRUST_PROXY).toEqual(['10.0.0.0/8', '192.0.2.1', 'fd00::/8', 'loopback']);
  });

  it.each(['true', '1', '*', '10.0.0.0/33', '10.0.0/8', '10.0.0.0/8/8', 'proxy.internal', 'fd00::/129'])(
    'refuses TRUST_PROXY=%s',
    (TRUST_PROXY) => {
      expect(() => httpConfig.load({ TRUST_PROXY })).toThrow('TRUST_PROXY: must be a list');
    },
  );

  it.each(['*', 'example.com', 'https://example.com/', 'https://example.com/path'])(
    'refuses CORS_ORIGINS=%s',
    (CORS_ORIGINS) => {
      expect(() => httpConfig.load({ CORS_ORIGINS })).toThrow('CORS_ORIGINS: must be a list of origins');
    },
  );
});
