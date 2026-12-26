import { person, problem, stubApi } from '@app/client/testing';
import { bootTheme } from '@app/client/boot';
import { authApi, type Connection, meApi, type Session } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderApp } from '../testing/render-app';

const ada = person();

const session = (number: number, extra: Partial<Session> = {}): Session => ({
  id: `01890a5d-ac96-774b-bcce-b302099a900${number}`,
  current: false,
  ip: '203.0.113.7',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
  createdAt: '2026-01-01T00:00:00.000Z',
  lastSeenAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2027-01-01T00:00:00.000Z',
  ...extra,
});

const google: Connection = { provider: 'google', label: 'ada@example.com', createdAt: '2026-01-01T00:00:00.000Z' };

const signedIn = () => stubApi().on(meApi.get, () => ada);

it('signs out another session, never offers that for this one', async () => {
  let items = [session(1, { current: true, userAgent: null }), session(2)];
  const api = signedIn()
    .on(meApi.sessions, () => ({ items }))
    .on(meApi.revokeSession, () => problem('internal', 500));
  const { user } = await renderApp('/settings?tab=sessions');

  const revoke = await screen.findByRole('button', { name: 'Sign out Firefox, Windows' });
  const [current] = within(screen.getByRole('main')).getAllByRole('listitem');
  expect(current).toHaveTextContent('Unknown deviceThis device');
  expect(within(current as HTMLElement).queryByRole('button')).toBeNull();
  await user.click(revoke);
  expect(await screen.findByText('internal. Detail of internal.')).toBeVisible();

  api.on(meApi.revokeSession, ({ params }) => {
    items = items.filter(({ id }) => id !== params['id']);
  });
  await user.click(revoke);
  await waitFor(() => expect(revoke).not.toBeInTheDocument());
  expect(screen.getByText('Unknown device')).toBeVisible();
});

it('saves the profile and applies the language of the account', async () => {
  let me = ada;
  const api = stubApi()
    .on(meApi.get, () => me)
    .on(meApi.update, ({ body }) => (me = { ...me, ...(body as Partial<typeof me>) }));
  const { user, address } = await renderApp('/settings');
  const name = await screen.findByLabelText('Name');
  await user.clear(name);
  await user.type(name, 'Countess');
  await user.click(screen.getByRole('combobox', { name: 'Language' }));
  await user.click(await screen.findByRole('option', { name: 'Русский' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeVisible();
  expect(api.sent(meApi.update)[0]?.body).toEqual({ displayName: 'Countess', locale: 'ru' });
  await user.click(screen.getByRole('tab', { name: 'Сеансы' }));
  await waitFor(() => expect(address()).toBe('/settings?tab=sessions'));
});

it('says next to the field that the current password is wrong', async () => {
  const api = signedIn().on(meApi.changePassword, () => problem('invalid_credentials', 401));
  const { user } = await renderApp('/settings?tab=password');
  await user.type(await screen.findByLabelText('New password'), 'new-password');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByLabelText('Current password')).toHaveAccessibleDescription('Fill in this field');
  expect(api.sent(meApi.changePassword)).toEqual([]);

  await user.type(screen.getByLabelText('Current password'), 'guess');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('This is not your current password'),
  );
});

it('links Telegram through the bot and refuses to remove the only way to sign in', async () => {
  signedIn()
    .on(meApi.connections, { items: [google] })
    .on(meApi.createTelegramLink, () => ({ url: 'https://t.me/example_bot?start=x', expiresAt: ada.createdAt }))
    .on(meApi.removeConnection, () => problem('last_sign_in_method', 409));
  const { user } = await renderApp('/settings?tab=connections&error=identity_in_use');
  expect(await screen.findByRole('alert')).toHaveTextContent('already connected to another user');

  await user.click(await screen.findByRole('button', { name: 'Connect' }));
  expect(await screen.findByRole('link', { name: 'Open Telegram' })).toHaveAttribute(
    'href',
    'https://t.me/example_bot?start=x',
  );
  await user.click(screen.getByRole('button', { name: 'Disconnect' }));
  const dialog = await screen.findByRole('alertdialog', { name: 'Disconnect Google?' });
  await user.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Detail of last_sign_in_method.');
});

it('changes the theme and signs out from the account menu', async () => {
  bootTheme();
  const api = signedIn().on(authApi.logout, () => undefined);
  const { user, address } = await renderApp('/settings?tab=appearance');
  await user.click(await screen.findByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }));
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(screen.getByRole('combobox', { name: 'Theme' })).toHaveTextContent('Dark');

  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(address()).toBe('/sign-in?returnTo=%2Fsettings%3Ftab%3Dappearance');
  expect(api.sent(authApi.logout)).toHaveLength(1);
});

it('keeps a typed name when the language is changed in the menu', async () => {
  let me = ada;
  stubApi()
    .on(meApi.get, () => me)
    .on(meApi.update, ({ body }) => (me = { ...me, ...(body as Partial<typeof me>) }));
  const { user } = await renderApp('/settings');
  await user.type(await screen.findByLabelText('Name'), '!');
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Русский' }));
  expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Язык' })).toHaveTextContent('Русский'));
  expect(screen.getByLabelText('Имя')).toHaveValue('Ada Lovelace!');
});
