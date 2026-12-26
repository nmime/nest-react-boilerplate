import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useApiQuery } from '../api/hooks';
import { json, page, person, problem } from '../testing/api';
import { createHarness, stubFetch } from '../testing/harness';
import { thingsApi } from '../testing/things';
import { ensureSession, refreshSession, useSession } from './session';

const signedOut = () => problem('unauthorized', 401);
const done = () => new Response(null, { status: 204 });

describe('session', () => {
  it('reads 401 as signed out, not as an error', async () => {
    stubFetch(signedOut);
    const { run } = await createHarness();
    const { result } = run(() => useSession());
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('signed-out'));
    expect(result.current).toMatchObject({ user: null, error: null });
    expect(result.current.can('users:read')).toBe(false);
  });

  it('knows the account and its permissions', async () => {
    stubFetch(() => json(person({ id: 'ann', permissions: ['users:read'] })));
    const { run } = await createHarness();
    const { result } = run(() => useSession());
    await waitFor(() => expect(result.current.user?.id).toBe('ann'));
    expect(result.current.status).toBe('signed-in');
    expect(result.current.can('users:read')).toBe(true);
    expect(result.current.can('users:write')).toBe(false);
  });

  it('asks once for many guards and fails when the API cannot be asked', async () => {
    const fetchMock = stubFetch(() => json(person({ id: 'ann' })));
    const { client } = await createHarness();
    await Promise.all([ensureSession(client), ensureSession(client)]);
    await expect(ensureSession(client)).resolves.toMatchObject({ id: 'ann' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    stubFetch(() => problem('internal', 500));
    const broken = await createHarness();
    await expect(ensureSession(broken.client)).rejects.toMatchObject({ code: 'internal' });
  });

  it('does not let an answer from before the sign-in win', async () => {
    let answerOld = (_: Response): void => undefined;
    const answers = [
      new Promise<Response>((resolve) => {
        answerOld = resolve;
      }),
      Promise.resolve(json(person({ id: 'ann' }))),
    ];
    stubFetch(() => answers.shift() ?? signedOut());
    const { client } = await createHarness();
    const guard = ensureSession(client);

    await expect(refreshSession(client)).resolves.toMatchObject({ id: 'ann' });
    answerOld(signedOut());

    await expect(guard).resolves.toMatchObject({ id: 'ann' });
    await expect(ensureSession(client)).resolves.toMatchObject({ id: 'ann' });
  });

  it('signs out once when any request finds the session gone, and forgets the data of the account', async () => {
    let valid = true;
    const fetchMock = stubFetch((url) => {
      if (!valid) return signedOut();
      return json(url === '/api/me' ? person({ id: 'ann' }) : page([]));
    });
    const { run, client, onError } = await createHarness();
    await client.api.call(thingsApi.list, {});
    client.setQueryData(['private'], 'secret');
    const { result } = run(() => useSession());
    await waitFor(() => expect(result.current.status).toBe('signed-in'));

    valid = false;
    fetchMock.mockClear();
    const calls = [thingsApi.list, thingsApi.list].map((list) => client.api.call(list, {}));
    await Promise.allSettled(calls);

    await waitFor(() => expect(result.current.status).toBe('signed-out'));
    expect(fetchMock.requests().filter((request) => request === 'GET /api/me')).toHaveLength(1);
    expect(client.getQueryData(['private'])).toBeUndefined();
    expect(onError).not.toHaveBeenCalled();
  });

  it('keeps the session when a late 401 is older than the sign-in', async () => {
    stubFetch((url) => (url === '/api/me' ? json(person({ id: 'ann' })) : signedOut()));
    const { client } = await createHarness();
    await ensureSession(client);
    await expect(client.api.call(thingsApi.list, {})).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(ensureSession(client)).resolves.toMatchObject({ id: 'ann' });
  });

  it('signs out, or stays signed in and reports when that fails', async () => {
    let answer = () => problem('unavailable', 503, { detail: 'Try later' });
    stubFetch((url) => (url === '/api/auth/logout' ? answer() : json(person({ id: 'ann' }))));
    const { run, onError } = await createHarness();
    const { result } = run(() => ({
      session: useSession(),
      things: useApiQuery(thingsApi.list, {}, { enabled: false }),
    }));
    await waitFor(() => expect(result.current.session.status).toBe('signed-in'));

    await act(() => result.current.session.signOut());
    expect(result.current.session.status).toBe('signed-in');
    expect(onError).toHaveBeenCalledWith('unavailable. Try later', expect.anything());

    answer = done;
    await act(() => result.current.session.signOut());
    await waitFor(() => expect(result.current.session.status).toBe('signed-out'));
  });
});
