import { badRequest } from '@app/core';
import type { UnitOfWork } from '@app/database';
import type { NotificationSender } from '@app/notifications';
import type { EntityManager } from '@mikro-orm/postgresql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authConfig } from './config';
import { hashPassword } from './credentials';
import type { OneTimeTokens } from './one-time-tokens';
import { RegistrationService } from './registration.service';
import type { SessionsService } from './sessions.service';
import type { AuthThrottles } from './throttles';

const client = { ip: '10.0.0.1' };
const password = 'correct horse';
const signedIn = { userId: 'u', token: 'session' };

describe('confirming an address', () => {
  const user = { id: 'u', email: 'ann@example.com', credentialRevision: 0, emailVerifiedAt: null as Date | null };
  const tokens = { ownerOf: vi.fn(async () => user), consume: vi.fn(async () => user) };
  const sessions = { start: vi.fn(async () => signedIn) };
  const throttles = { login: vi.fn(async () => undefined), loginSucceeded: vi.fn(async () => undefined) };
  let service: RegistrationService;
  const confirm = (given: string) => service.confirm({ token: 'link', password: given }, client);

  beforeEach(async () => {
    vi.clearAllMocks();
    user.emailVerifiedAt = null;
    const hash = await hashPassword(password);
    const em = { findOne: async () => ({ hash }) } as unknown as EntityManager;
    service = new RegistrationService(
      authConfig.load({}),
      em,
      { run: (work: (em: EntityManager) => unknown) => work(em) } as unknown as UnitOfWork,
      sessions as unknown as SessionsService,
      tokens as unknown as OneTimeTokens,
      {} as NotificationSender,
      throttles as unknown as AuthThrottles,
    );
  });

  it('signs in with the password of the account', async () => {
    expect(await confirm(password)).toBe(signedIn);
    expect(tokens.consume).toHaveBeenCalledWith(expect.anything(), 'verify-email', 'link');
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(throttles.loginSucceeded).toHaveBeenCalledWith(user.email, client.ip);
  });

  it('keeps the link and changes nothing when the password is wrong', async () => {
    await expect(confirm('wrong password')).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' });
    expect(throttles.login).toHaveBeenCalledWith(user.email, client.ip);
    expect(tokens.consume).not.toHaveBeenCalled();
    expect(sessions.start).not.toHaveBeenCalled();
    expect(user.emailVerifiedAt).toBeNull();
  });

  it('starts no session when the link stopped working during the check', async () => {
    tokens.consume.mockRejectedValueOnce(badRequest(undefined, 'token_invalid'));
    await expect(confirm(password)).rejects.toMatchObject({ status: 400, code: 'token_invalid' });
    expect(sessions.start).not.toHaveBeenCalled();
  });
});
