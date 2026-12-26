import { person, problem, stubApi } from '@app/client/testing';
import { createAppQueryClient, createI18n } from '@app/client';
import { authApi, meApi } from '@app/contracts';
import { screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { catalogs } from '../i18n/catalogs';
import { renderApp } from '../testing/render-app';
import { Gate } from './gate';
import { type Launch, markUsed, readLaunch } from './launch';
import { createLaunchSignIn } from './launch-sign-in';
import type { Telegram } from './telegram';

const ada = person();

const initData = new URLSearchParams({ user: JSON.stringify({ id: 1, language_code: 'ru' }), hash: 'signed' });
const raw = new URLSearchParams({
  tgWebAppData: initData.toString(),
  tgWebAppPlatform: 'ios',
  tgWebAppVersion: '9.0',
}).toString();
const launch: Launch = { raw, initData: initData.toString(), language: 'ru', fresh: true };

afterEach(() => {
  location.hash = '';
  sessionStorage.clear();
  vi.useRealTimers();
});

it('recognises Telegram by its launch parameters, also after a reload without them', () => {
  expect(readLaunch()).toBeNull();
  location.hash = 'section';
  expect(readLaunch()).toBeNull();

  location.hash = raw;
  expect(readLaunch()).toEqual(launch);
  markUsed(launch);
  location.hash = '';
  expect(readLaunch()).toEqual({ ...launch, fresh: false });
});

async function createSignIn() {
  const client = createAppQueryClient({ i18n: await createI18n(catalogs), onError: () => undefined });
  return createLaunchSignIn(client, launch);
}

it('tries a temporary failure twice in 30 seconds, more only by hand', async () => {
  const api = stubApi().on(authApi.telegramMiniApp, () => problem('unavailable', 503));
  const signIn = await createSignIn();
  vi.useFakeTimers();
  const tries = () => api.sent(authApi.telegramMiniApp).length;
  const outcome = async (attempt: Promise<void>) => {
    const settled = attempt.then(
      () => 'signed in',
      (error: { code: string }) => error.code,
    );
    await vi.advanceTimersByTimeAsync(5000);
    return settled;
  };

  expect(await outcome(Promise.all([signIn(), signIn()]).then(() => undefined))).toBe('unavailable');
  expect(tries()).toBe(2);
  expect(await outcome(signIn())).toBe('unavailable');
  expect(tries()).toBe(2);
  expect(await outcome(signIn({ byHand: true }))).toBe('unavailable');
  expect(tries()).toBe(4);
  await vi.advanceTimersByTimeAsync(30_000);
  api.on(authApi.telegramMiniApp, () => ada).on(meApi.get, () => ada);
  expect(await outcome(signIn())).toBe('signed in');
});

it('does not send refused launch data again', async () => {
  const api = stubApi().on(authApi.telegramMiniApp, () => problem('sign_in_failed', 401));
  const signIn = await createSignIn();
  await expect(signIn()).rejects.toMatchObject({ code: 'sign_in_failed' });
  expect(api.sent(authApi.telegramMiniApp)).toHaveLength(1);
});

it('sends accepted launch data only once and repeats the question who is signed in', async () => {
  const api = stubApi().on(authApi.telegramMiniApp, ada).on(meApi.get, problem('internal', 500));
  const signIn = await createSignIn();
  await expect(signIn()).rejects.toMatchObject({ code: 'internal' });
  api.on(meApi.get, ada);
  await signIn();
  expect(api.sent(authApi.telegramMiniApp)).toHaveLength(1);
});

const telegram = (onClose: () => void): Telegram => ({
  Gate: ({ children }) => (
    <Gate launch={launch} onClose={onClose}>
      {children}
    </Gate>
  ),
  connectBackButton: () => undefined,
  confirmClosing: () => undefined,
});

it('opens the app with the launch data and offers no sign-out', async () => {
  const api = stubApi();
  api.on(authApi.telegramMiniApp, () => {
    api.on(meApi.get, () => ada);
    return ada;
  });
  const { user } = await renderApp('/settings?tab=appearance', { telegram: telegram(vi.fn()) });
  await user.click(await screen.findByRole('button', { name: 'Account' }));
  expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: 'Sign out' })).toBeNull();
  expect(api.sent(authApi.telegramMiniApp).map(({ body }) => body)).toEqual([{ initData: launch.initData }]);
});

it('shows a way out when the launch data is refused', async () => {
  const api = stubApi().on(authApi.telegramMiniApp, () => problem('sign_in_failed', 401));
  const onClose = vi.fn();
  const { user } = await renderApp('/settings?tab=appearance', { telegram: telegram(onClose) });
  expect(await screen.findByRole('heading', { level: 1, name: 'Could not sign in with Telegram' })).toBeVisible();
  expect(document.title).toMatch(/^Could not sign in/);
  expect(await screen.findByText(/open it again from the chat/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledOnce();

  api.on(authApi.telegramMiniApp, () => {
    api.on(meApi.get, () => ada);
    return ada;
  });
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Settings' })).toBeVisible();
});

it('does not advise to open the app again when that cannot help', async () => {
  stubApi().on(authApi.telegramMiniApp, problem('account_blocked', 403));
  await renderApp('/', { telegram: telegram(vi.fn()) });
  expect(await screen.findByText('account_blocked. Detail of account_blocked.')).toBeVisible();
  expect(screen.queryByText(/open it again from the chat/)).toBeNull();
});
