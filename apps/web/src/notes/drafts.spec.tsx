import { refreshSession } from '@app/client';
import { page, person, problem, stubApi } from '@app/client/testing';
import { authApi, meApi, notesApi } from '@app/contracts';
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { note } from '../testing/fixtures';
import { renderApp } from '../testing/render-app';

const ada = person();
const bob = person({ id: '01900000-0000-7000-8000-000000000002', displayName: 'Bob', email: 'bob@example.com' });
const address = `/notes/${note(1).id}`;

beforeEach(() => sessionStorage.clear());

const signedIn = () =>
  stubApi()
    .on(meApi.get, ada)
    .on(notesApi.list, page([note(1)]))
    .on(notesApi.get, note(1));

async function changeTitle() {
  const app = await renderApp(address);
  await app.user.type(await screen.findByLabelText('Title'), '!');
  return app;
}

it('brings unsaved text back after the session has ended, until it is saved', async () => {
  const api = signedIn()
    .on(notesApi.update, problem('unauthorized', 401))
    .on(authApi.login, () => {
      api.on(meApi.get, ada);
      return ada;
    });
  const { user } = await changeTitle();
  api.on(meApi.get, problem('unauthorized', 401));
  await user.click(screen.getByRole('button', { name: 'Save' }));

  await user.type(await screen.findByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'password1234');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByDisplayValue('Note 1!')).toBeVisible();
  expect(screen.getByText('Not saved yet')).toBeVisible();

  api.on(notesApi.update, () => {
    api.on(notesApi.get, note(1, { title: 'Note 1!' }));
    return note(1, { title: 'Note 1!' });
  });
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByText('Not saved yet')).toBeNull());
  await waitFor(() => expect(sessionStorage).toHaveLength(0));
});

it('asks before signing out with unsaved text, and then forgets it', async () => {
  const api = signedIn().on(authApi.logout, undefined);
  const { user } = await changeTitle();
  const signOut = async () => {
    await user.click(screen.getByRole('button', { name: 'Account' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
  };
  await signOut();
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(api.sent(authApi.logout)).toEqual([]);
  expect(sessionStorage).toHaveLength(1);

  await signOut();
  await user.click(await screen.findByRole('button', { name: 'Leave' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(sessionStorage).toHaveLength(0);
});

it('shows nothing of the previous account when another one signs in elsewhere', async () => {
  const api = signedIn();
  const { router } = await renderApp('/notes');
  await screen.findByRole('link', { name: 'Note 1' });
  api.on(meApi.get, bob).on(notesApi.list, page([note(2)]));
  // What the page does when it gets the focus back.
  await act(() => refreshSession(router.options.context.client));
  expect(await screen.findByRole('link', { name: 'Note 2' })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Note 1' })).toBeNull();
});
