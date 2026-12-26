import type { Principal } from '@app/core';
import { conflict } from '@app/core';
import type { UnitOfWork } from '@app/database';
import type { EntityManager } from '@mikro-orm/postgresql';
import { describe, expect, it, vi } from 'vitest';
import { authConfig } from './config';
import type { ProviderFlow } from './cookies';
import type { IdentitiesService } from './identities.service';
import type { OidcClient } from './oidc-client';
import { ProviderSignInService } from './provider-sign-in.service';

const flow: ProviderFlow = { provider: 'google', state: 's', nonce: 'n', codeVerifier: 'v', returnTo: '/notes?a=1' };
const principal: Principal = { userId: 'u', sessionId: 'mine', roles: [], permissions: new Set(), locale: 'en' };
const person = { subject: '1', emailVerified: false, profile: {} };

function setup() {
  const signedIn = { userId: 'u', token: 't' };
  const identities = { signIn: vi.fn(async () => signedIn), connect: vi.fn() };
  const oidc = { finish: vi.fn(async () => person) };
  const service = new ProviderSignInService(
    authConfig.load({ PUBLIC_URL: 'https://app.example.com' }),
    oidc as unknown as OidcClient,
    identities as unknown as IdentitiesService,
    { run: (work: (em: EntityManager) => unknown) => work({} as EntityManager) } as unknown as UnitOfWork,
  );
  const finish = (changes: Partial<Parameters<typeof service.finish>[0]>) =>
    service.finish({
      provider: 'google',
      query: {},
      flow,
      principal: null,
      client: { ip: '1.1.1.1' },
      locale: 'en',
      ...changes,
    });
  return { finish, identities, oidc, signedIn };
}

describe('callback of a provider', () => {
  it('signs in and returns to where the person started', async () => {
    const { finish, signedIn } = setup();
    expect(await finish({})).toEqual({ location: 'https://app.example.com/notes?a=1', signedIn });
  });

  it('sends a failure to the sign-in page with its code', async () => {
    const { finish, identities, oidc } = setup();
    const signInPage = 'https://app.example.com/sign-in?error=sign_in_failed';
    expect(await finish({ flow: undefined })).toEqual({ location: signInPage });
    expect(await finish({ provider: 'telegram' })).toEqual({ location: `${signInPage}&returnTo=%2Fnotes%3Fa%3D1` });
    expect(oidc.finish).not.toHaveBeenCalled();
    identities.signIn.mockRejectedValueOnce(new Error('database is down'));
    expect((await finish({ flow: { ...flow, returnTo: '/' } })).location).toBe(
      'https://app.example.com/sign-in?error=internal',
    );
  });

  it.each([
    ['/admin', '/admin/sign-in'],
    ['/admin/users', '/admin/sign-in'],
    ['/admin?tab=1', '/admin/sign-in'],
    ['/admin#top', '/admin/sign-in'],
    ['/administration', '/sign-in'],
  ])('sends a failure of a sign-in for %s to %s', async (returnTo, page) => {
    const { location } = await setup().finish({ provider: 'telegram', flow: { ...flow, returnTo } });
    const { pathname, searchParams } = new URL(location);
    expect([pathname, searchParams.get('returnTo')]).toEqual([page, returnTo]);
  });

  it('never leaves the app', async () => {
    const { finish } = setup();
    expect((await finish({ flow: { ...flow, returnTo: '//evil.example.com' } })).location).toBe(
      'https://app.example.com',
    );
  });

  it('links only for the session that started it', async () => {
    const { finish, identities, oidc } = setup();
    const linking = { ...flow, sessionId: 'mine' };
    const refused = { location: 'https://app.example.com/notes?a=1&error=unauthorized' };
    expect(await finish({ flow: linking })).toEqual(refused);
    expect(await finish({ flow: linking, principal: { ...principal, sessionId: 'other' } })).toEqual(refused);
    expect(oidc.finish).not.toHaveBeenCalled();

    expect(await finish({ flow: linking, principal })).toEqual({ location: 'https://app.example.com/notes?a=1' });
    expect(identities.connect).toHaveBeenCalledWith({}, 'u', { provider: 'google', locale: 'en', ...person });
    expect(identities.signIn).not.toHaveBeenCalled();

    identities.connect.mockRejectedValueOnce(conflict(undefined, 'identity_in_use'));
    expect((await finish({ flow: linking, principal })).location).toContain('&error=identity_in_use');
  });
});
