import { page, problem } from '@app/client/testing';
import { authApi, type Broadcast, broadcastsApi } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { asRole } from '../testing/accounts';
import { renderApp } from '../testing/render-app';

const draft: Broadcast = {
  id: '01900000-0000-7000-8000-000000000301',
  title: 'Maintenance',
  body: 'Tonight at ten.',
  channels: ['email'],
  audience: { locale: null },
  status: 'draft',
  deliveries: { total: 0, delivered: 0, failed: 0 },
  createdBy: null,
  createdAt: '2026-02-02T09:00:00.000Z',
  startedAt: null,
  finishedAt: null,
};

afterEach(() => {
  vi.useRealTimers();
});

it('creates a draft with a preview and opens it', async () => {
  const api = asRole('admin').on(broadcastsApi.list, page([])).on(broadcastsApi.get, draft);
  api.on(broadcastsApi.create, problem('unavailable', 503));
  const { user, url } = await renderApp('/broadcasts');
  await user.click(await screen.findByRole('link', { name: 'New broadcast' }));
  await user.click(await screen.findByRole('button', { name: 'Save draft' }));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveAccessibleDescription('Fill in this field'),
  );
  expect(api.sent(broadcastsApi.create)).toEqual([]);

  await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Maintenance');
  await user.type(screen.getByRole('textbox', { name: 'Text' }), 'Tonight at ten.');
  await user.click(screen.getByRole('checkbox', { name: 'Telegram' }));
  expect(within(screen.getByRole('region', { name: 'Message' })).getByText('Tonight at ten.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('unavailable. Detail of unavailable.')).toBeVisible();

  api.on(broadcastsApi.create, draft);
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(url()).toBe(`/broadcasts/${draft.id}`));
  expect(api.sent(broadcastsApi.create).at(-1)?.body).toEqual({
    title: 'Maintenance',
    body: 'Tonight at ten.',
    channels: ['email', 'telegram'],
    audience: { locale: null },
  });
});

it('sends only what is saved, after a confirmation, then follows the progress and stops', async () => {
  let current = draft;
  const api = asRole('admin')
    .on(broadcastsApi.get, () => current)
    .on(broadcastsApi.update, ({ body }) => (current = { ...current, ...(body as Partial<Broadcast>) }))
    .on(broadcastsApi.send, () => {
      current = { ...current, status: 'sending', startedAt: '2026-02-02T09:05:00.000Z' };
      return current;
    })
    .on(broadcastsApi.cancel, () => (current = { ...current, status: 'canceled' }));
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const { user } = await renderApp(`/broadcasts/${draft.id}`);

  const send = await screen.findByRole('button', { name: 'Send' });
  await user.type(screen.getByRole('textbox', { name: 'Title' }), ' tonight');
  expect(send).toHaveAccessibleDescription('Save your changes before sending.');
  await user.click(send);
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await waitFor(() => expect(send).not.toHaveAttribute('aria-disabled'));

  await user.click(send);
  const dialog = await screen.findByRole('alertdialog', { name: 'Send “Maintenance tonight”?' });
  expect(within(dialog).getByText('Everyone')).toBeVisible();
  expect(api.sent(broadcastsApi.send)).toEqual([]);
  await user.click(within(dialog).getByRole('button', { name: 'Send now' }));
  expect(await screen.findByRole('progressbar', { name: '0 delivered, 0 failed, 0 in total' })).toBeVisible();

  current = { ...current, deliveries: { total: 10, delivered: 4, failed: 1 } };
  await vi.advanceTimersByTimeAsync(2100);
  const progress = await screen.findByRole('progressbar', { name: '4 delivered, 1 failed, 10 in total' });
  expect(progress).toHaveAttribute('aria-valuenow', '50');

  await user.click(screen.getByRole('button', { name: 'Stop sending' }));
  const stop = await screen.findByRole('alertdialog', { name: 'Stop this broadcast?' });
  await user.click(within(stop).getByRole('button', { name: 'Stop sending' }));
  expect(await screen.findByText('Canceled')).toBeVisible();
  const reads = api.sent(broadcastsApi.get).length;
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.sent(broadcastsApi.get)).toHaveLength(reads);
});

it('is read-only without the permission to write', async () => {
  asRole('support').on(broadcastsApi.get, draft);
  await renderApp(`/broadcasts/${draft.id}`);
  expect(await screen.findByText('Tonight at ten.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Send' })).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

it('shows and sends the text of a colleague, not the cached copy', async () => {
  const api = asRole('admin')
    .on(broadcastsApi.list, page([draft]))
    .on(broadcastsApi.get, draft);
  const { user } = await renderApp('/broadcasts');
  await user.click(await screen.findByRole('link', { name: 'Maintenance' }));
  expect(await screen.findByRole('textbox', { name: 'Title' })).toHaveValue('Maintenance');

  api.on(broadcastsApi.get, { ...draft, title: 'Cancelled' });
  await user.click(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByRole('alertdialog', { name: 'Send “Cancelled”?' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Cancelled');
});

it('asks before unsaved changes are lost, also by signing out', async () => {
  const api = asRole('admin')
    .on(broadcastsApi.get, draft)
    .on(broadcastsApi.list, page([draft]))
    .on(authApi.logout, undefined);
  const { user, url } = await renderApp(`/broadcasts/${draft.id}`);
  await user.type(await screen.findByRole('textbox', { name: 'Title' }), '!');
  await user.click(screen.getByRole('link', { name: 'All broadcasts' }));
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Maintenance!');

  await user.click(screen.getByRole('button', { name: /^Account menu/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }));
  expect(api.sent(authApi.logout)).toEqual([]);

  await user.click(screen.getByRole('link', { name: 'All broadcasts' }));
  await user.click(await screen.findByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(url()).toBe('/broadcasts'));
});
