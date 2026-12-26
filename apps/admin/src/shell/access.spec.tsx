import { page, problem, stubApi } from '@app/client/testing';
import { auditApi, authApi, jobsApi, meApi, usersApi } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { asRole, signedIn, signedOut } from '../testing/accounts';
import { renderApp } from '../testing/render-app';

const options = { providers: [], telegramBot: null };

it('signs in and opens the page that was asked for', async () => {
  let session: typeof signedOut | ReturnType<typeof signedIn> = signedOut;
  const api = stubApi()
    .on(meApi.get, () => session)
    .on(authApi.options, options)
    .on(usersApi.list, page([]))
    .on(authApi.login, problem('invalid_credentials', 401));
  const { user, url } = await renderApp('/users?status=blocked');

  await user.type(await screen.findByLabelText('Email'), 'Ann@Example.com');
  await user.type(screen.getByLabelText('Password'), 'wrong{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent('Detail of invalid_credentials.');

  api.on(authApi.login, () => (session = signedIn('support')));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
  expect(url()).toBe('/users?status=blocked');
  expect(api.sent(authApi.login).at(-1)?.body).toEqual({ email: 'ann@example.com', password: 'wrong' });
  await waitFor(() => expect(document.title).toMatch(/^Users · /));
});

it('starts a provider sign-in that returns to the wanted page', async () => {
  const api = stubApi()
    .on(meApi.get, signedOut)
    .on(authApi.options, { providers: ['google'], telegramBot: null })
    .on(authApi.startProvider, problem('unavailable', 503));
  const { user } = await renderApp('/jobs');
  await user.click(await screen.findByRole('button', { name: 'Continue with Google' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Detail of unavailable.');
  expect(api.sent(authApi.startProvider)).toMatchObject([
    { params: { provider: 'google' }, body: { returnTo: '/admin/jobs' } },
  ]);
});

it('tells an account without any permission so, and lets it sign out', async () => {
  const api = asRole('user').on(authApi.options, options).on(authApi.logout, undefined);
  const { user, url } = await renderApp('/users');
  expect(await screen.findByRole('heading', { name: 'No access to the admin console' })).toBeVisible();
  expect(screen.getByText(/ann@example.com/)).toBeVisible();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  expect(api.sent(usersApi.list)).toEqual([]);

  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByLabelText('Password')).toBeVisible();
  expect(url()).toMatch(/^\/sign-in/);
});

it('hides what a missing permission covers and refuses a direct link', async () => {
  const me = signedIn('support');
  const api = stubApi()
    .on(meApi.get, { ...me, permissions: ['users:read'] })
    .on(usersApi.stats, { total: 10, blocked: 3, createdLast7Days: 1, activeLast24Hours: 2 });
  const { user } = await renderApp('/jobs?state=dead');
  expect(await screen.findByRole('heading', { name: 'You cannot open this page' })).toBeVisible();
  const links = within(screen.getByRole('navigation', { name: 'Main navigation' })).getAllByRole('link');
  expect(links.map(({ textContent }) => textContent)).toEqual(['Dashboard', 'Users']);

  await user.click(screen.getByRole('link', { name: 'Go to the dashboard' }));
  expect(await screen.findByRole('link', { name: 'Active 7' })).toHaveAttribute('href', '/admin/users?status=active');
  expect(screen.queryByRole('region', { name: 'Jobs' })).not.toBeInTheDocument();
  expect(api.sent(jobsApi.stats)).toEqual([]);
  expect(api.sent(auditApi.list)).toEqual([]);
});

it('opens the sign-in page when the session ends', async () => {
  let session: typeof signedOut | ReturnType<typeof signedIn> = signedIn('support');
  stubApi()
    .on(meApi.get, () => session)
    .on(authApi.options, options)
    .on(usersApi.list, () => (session === signedOut ? signedOut : page([])));
  const { user, url } = await renderApp('/users');
  await screen.findByText('No users yet');
  session = signedOut;
  await user.type(screen.getByRole('searchbox'), 'x{Enter}');
  expect(await screen.findByLabelText('Password')).toBeVisible();
  expect(url()).toBe('/sign-in?returnTo=%2Fadmin%2Fusers%3Fsearch%3Dx');
});

it('switches the language from the account menu', async () => {
  asRole('support').on(usersApi.list, page([]));
  const { user } = await renderApp('/users');
  await user.click(await screen.findByRole('button', { name: 'Account menu of Ann Admin' }));
  await user.click(await screen.findByRole('menuitemradio', { name: 'Русский' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Пользователи' })).toBeInTheDocument();
});

it('says why a provider sign-in failed', async () => {
  stubApi();
  await renderApp('/sign-in?error=email_not_verified');
  expect(await screen.findByRole('alert')).toHaveTextContent('Confirm your email address first.');
});

it('names the page that does not load', async () => {
  asRole('support').on(meApi.get, problem('internal', 500));
  await renderApp('/users');
  expect(await screen.findByRole('heading', { level: 1, name: 'Could not load this' })).toBeVisible();
  expect(document.title).toMatch(/^Could not load this · /);
});
