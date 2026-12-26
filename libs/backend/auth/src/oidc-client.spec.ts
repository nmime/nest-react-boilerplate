import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authConfig } from './config';
import { OidcClient } from './oidc-client';
import { createFakeProvider } from './testing/fake-provider';

const config = authConfig.load({
  PUBLIC_URL: 'https://app.example.com',
  GOOGLE_CLIENT_ID: 'google-id',
  GOOGLE_CLIENT_SECRET: 'google-secret',
  TELEGRAM_CLIENT_ID: '77',
  TELEGRAM_CLIENT_SECRET: 'telegram-secret',
});
const person = { sub: 'g-1', email: 'Ann@Example.com', email_verified: true, name: 'Ann' };

describe('OidcClient', () => {
  let google: ReturnType<typeof createFakeProvider>;
  let client: OidcClient;
  beforeEach(() => {
    google = createFakeProvider('https://accounts.google.com', { id: 'google-id', secret: 'google-secret' });
    vi.stubGlobal('fetch', google.fetch);
    client = new OidcClient(config);
  });

  const start = async (provider: 'google' | 'telegram' = 'google') => {
    const { authorizationUrl, checks } = await client.start(provider);
    return { authorizationUrl, flow: { provider, returnTo: '/', ...checks } };
  };

  it('asks with PKCE, state and nonce, and the redirect address of PUBLIC_URL', async () => {
    const { authorizationUrl, flow } = await start();
    const { origin, searchParams } = new URL(authorizationUrl);
    expect(origin).toBe('https://accounts.google.com');
    expect(Object.fromEntries(searchParams)).toMatchObject({
      response_type: 'code',
      client_id: 'google-id',
      redirect_uri: 'https://app.example.com/api/auth/providers/google/callback',
      scope: 'openid email profile',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge_method: 'S256',
    });
    expect(authorizationUrl).not.toContain(flow.codeVerifier);
  });

  it('returns the proven person', async () => {
    const { authorizationUrl, flow } = await start();
    expect(await client.finish('google', google.approve(authorizationUrl, person), flow)).toEqual({
      subject: 'g-1',
      email: 'ann@example.com',
      emailVerified: true,
      profile: { name: 'Ann', email: 'ann@example.com' },
    });
  });

  it('knows a Telegram person by the user id and not by `sub`', async () => {
    const telegram = createFakeProvider('https://oauth.telegram.org', { id: '77', secret: 'telegram-secret' });
    vi.stubGlobal('fetch', telegram.fetch);
    const claims = { sub: '9999999999999', id: 42, name: 'Ann', preferred_username: 'ann' };
    const { authorizationUrl, flow } = await start('telegram');
    expect(await client.finish('telegram', telegram.approve(authorizationUrl, claims), flow)).toEqual({
      subject: '42',
      emailVerified: false,
      profile: { name: 'Ann', username: 'ann' },
    });
    const again = await start('telegram');
    const withoutId = telegram.approve(again.authorizationUrl, { sub: '9999999999999' });
    await expect(client.finish('telegram', withoutId, again.flow)).rejects.toMatchObject({ code: 'sign_in_failed' });
  });

  it.each([
    ['another state', { state: 'x' }, {}, {}],
    ['another nonce', {}, { nonce: 'x' }, {}],
    ['another PKCE verifier', {}, { codeVerifier: 'x'.repeat(43) }, {}],
    ['another issuer', { iss: 'https://evil.example.com' }, {}, {}],
    ['a token for another client', {}, {}, { aud: 'other' }],
    ['an expired token', {}, {}, { exp: 1000 }],
    ['a refusal', { error: 'access_denied' }, {}, {}],
  ])('refuses %s', async (_, query, checks, tamper) => {
    const { authorizationUrl, flow } = await start();
    google.tamper = tamper;
    const callback = { ...google.approve(authorizationUrl, person), ...query };
    await expect(client.finish('google', callback, { ...flow, ...checks })).rejects.toMatchObject({
      code: 'sign_in_failed',
      status: 401,
    });
  });

  it('discovers a provider once, and again after a failure', async () => {
    google.down = true;
    await expect(client.start('google')).rejects.toMatchObject({ code: 'unavailable', status: 503 });
    google.down = false;
    await Promise.all([start(), start()]);
    await start();
    expect(google.discoveries).toBe(1);
  });

  it('knows only the providers that are configured', async () => {
    expect(client.enabled).toEqual(['google', 'telegram']);
    await expect(new OidcClient(authConfig.load({})).start('google')).rejects.toMatchObject({ code: 'not_found' });
  });
});
