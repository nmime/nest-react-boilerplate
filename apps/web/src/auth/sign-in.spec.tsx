import { authApi, meApi, notesApi } from '@app/contracts';
import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ada, problem, stubApi } from '../testing/api-stub';
import { renderApp } from '../testing/render-app';

const emptyPage = () => ({ items: [], nextCursor: null });

/** An API that knows Ada once her password was accepted. */
function apiWithLogin() {
  const api = stubApi().on(notesApi.list, emptyPage);
  return api.on(authApi.login, () => {
    api.on(meApi.get, () => ada);
    return ada;
  });
}

type User = Awaited<ReturnType<typeof renderApp>>['user'];
async function signIn(user: User, password = 'password1234') {
  await user.type(await screen.findByLabelText('Email'), ' Ada@Example.com ');
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

it('sends a guest to sign in and back to the page they wanted', async () => {
  const api = apiWithLogin();
  const { user, address } = await renderApp('/notes?search=tea');

  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(address()).toBe('/sign-in?returnTo=%2Fnotes%3Fsearch%3Dtea');
  await signIn(user);

  expect(await screen.findByRole('heading', { name: 'Notes' })).toBeVisible();
  expect(address()).toBe('/notes?search=tea');
  expect(api.sent(authApi.login)[0]?.body).toEqual({ email: 'ada@example.com', password: 'password1234' });
});

it('ignores a return address outside of the app', async () => {
  apiWithLogin();
  const { user, address } = await renderApp('/sign-in?returnTo=%2F%2Fevil.example');
  await signIn(user);
  await waitFor(() => expect(address()).toBe('/notes'));
});

it('says why the sign-in failed and keeps the form', async () => {
  const api = stubApi().on(authApi.login, () => problem('invalid_credentials', 401));
  const { user, address } = await renderApp('/sign-in');
  await signIn(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password.');
  expect(screen.getByLabelText('Password')).toHaveValue('password1234');
  expect(address()).toBe('/sign-in');

  api.on(authApi.login, () => problem('email_not_verified', 403));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(await screen.findByRole('link', { name: 'Send the confirmation email again' }));
  expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  expect(screen.getByLabelText('Email')).toHaveValue('Ada@Example.com');
});

it('checks the form before anything is sent', async () => {
  const api = stubApi();
  const { user } = await renderApp('/register');
  await user.type(await screen.findByLabelText('Password'), 'short');
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  expect(await screen.findByText('At least 8 characters', { selector: '[id$=error] *' })).toBeVisible();
  expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(/Enter an email address/);
  expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('Fill in this field');
  expect(api.sent(authApi.register)).toEqual([]);
});

it('takes somebody who is signed in away from the guest pages', async () => {
  stubApi()
    .on(meApi.get, () => ada)
    .on(notesApi.list, emptyPage);
  const { address } = await renderApp('/register');
  expect(await screen.findByText('No notes yet')).toBeVisible();
  expect(address()).toBe('/notes');
});

it('explains a failed provider sign-in and starts another one', async () => {
  const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
  const api = stubApi().on(authApi.startProvider, () => ({ authorizationUrl: 'https://provider.example/start' }));
  const { user } = await renderApp('/sign-in?error=identity_in_use&returnTo=%2Fsettings');
  expect(await screen.findByRole('alert')).toHaveTextContent('already connected to another user');
  await user.click(await screen.findByRole('button', { name: 'Continue with Google' }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith('https://provider.example/start'));
  expect(api.sent(authApi.startProvider)[0]).toMatchObject({
    params: { provider: 'google' },
    body: { returnTo: '/settings' },
  });
});

it('confirms an address only after a click, because a mail scanner may open the link first', async () => {
  const token = 'a'.repeat(43);
  const api = stubApi().on(authApi.verifyEmail, () => undefined);
  const { user } = await renderApp(`/verify-email?token=${token}`);
  const confirm = await screen.findByRole('button', { name: 'Confirm email' });
  expect(api.sent(authApi.verifyEmail)).toEqual([]);
  await user.click(confirm);
  expect(await screen.findByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  expect(api.sent(authApi.verifyEmail)[0]?.body).toEqual({ token });
});
