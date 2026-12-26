import { page, problem } from '@app/client/testing';
import { auditApi, type AuditEvent, type Role, type UserDetail, usersApi, type UserSummary } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { asRole } from '../testing/accounts';
import { renderApp } from '../testing/render-app';

const id = '01900000-0000-7000-8000-000000000042';
const summary: UserSummary = {
  id,
  email: 'bob@example.com',
  emailVerified: false,
  displayName: 'Bob',
  status: 'active',
  roles: ['user'],
  createdAt: '2026-02-01T10:00:00.000Z',
  lastSeenAt: null,
};
const bob: UserDetail = {
  ...summary,
  locale: 'ru',
  hasPassword: false,
  connections: [{ provider: 'google', label: 'bob@gmail.com', createdAt: '2026-02-01T10:00:00.000Z' }],
  activeSessions: 2,
};
const blocked: AuditEvent = {
  id: '01900000-0000-7000-8000-000000000077',
  actor: { id: '01900000-0000-7000-8000-000000000001', displayName: 'Ann Admin', email: null },
  action: 'user.unblocked',
  targetType: 'user',
  targetId: id,
  reason: 'Appeal accepted',
  before: null,
  after: null,
  requestId: null,
  createdAt: '2026-02-02T10:00:00.000Z',
};

const openUser = (actor: Role, target: Partial<UserDetail> = {}) => {
  const api = asRole(actor)
    .on(usersApi.get, { ...bob, ...target })
    .on(auditApi.list, page([blocked]));
  return renderApp(`/users/${id}`).then((app) => ({ ...app, api }));
};

it('keeps the filters in the URL and starts at the first page when they change', async () => {
  const api = asRole('support').on(usersApi.list, page([summary]));
  const { user, url } = await renderApp('/users?status=blocked&role=nonsense&cursor=c2');
  expect(await screen.findByRole('link', { name: /Bob/ })).toHaveAttribute('href', `/admin/users/${id}`);
  expect(api.sent(usersApi.list)).toMatchObject([{ query: { status: 'blocked', cursor: 'c2' } }]);
  expect(screen.getByRole('combobox', { name: 'Status' })).toHaveTextContent('Blocked');
  expect(screen.getByRole('combobox', { name: 'Role' })).toHaveTextContent('Role: any');

  await user.type(screen.getByRole('searchbox', { name: 'Email, name or exact id' }), '123 ');
  await waitFor(() => expect(url()).toBe('/users?status=blocked&search=123'));
  expect(api.sent(usersApi.list).at(-1)?.query).toEqual({ status: 'blocked', search: '123' });

  screen.getByRole('combobox', { name: 'Status' }).focus();
  await user.keyboard('{Enter}{Home}{Enter}');
  await waitFor(() => expect(url()).toBe('/users?search=123'));
});

it('pages forward and back, and clears filters that match nothing', async () => {
  asRole('support').on(usersApi.list, ({ query }) => {
    if (query['search']) return page<UserSummary>([]);
    return query['cursor'] ? page([{ ...summary, displayName: 'Second' }]) : page([summary], 'next');
  });
  const { user, url } = await renderApp('/users?search=zzz');
  await user.click(await screen.findByRole('button', { name: 'Clear filters' }));
  await screen.findByRole('link', { name: /Bob/ });
  expect(screen.getByRole('searchbox')).toHaveValue('');

  await user.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByRole('link', { name: /Second/ });
  expect(url()).toBe('/users?cursor=next');
  await user.click(screen.getByRole('button', { name: 'Previous' }));
  await screen.findByRole('link', { name: /Bob/ });
  expect(url()).toBe('/users');
});

it('shows an account with its sign-in data and recent changes', async () => {
  const { api } = await openUser('support');
  expect(await screen.findByRole('heading', { level: 1, name: 'Bob' })).toBeVisible();
  expect(screen.getByText('bob@gmail.com')).toBeVisible();
  expect(screen.getByText('2 active')).toBeVisible();
  expect(screen.getByText('Not confirmed')).toBeVisible();
  expect(await screen.findByText('User unblocked')).toBeVisible();
  expect(screen.getByText('Appeal accepted')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Show all' })).toHaveAttribute(
    'href',
    `/admin/audit?targetType=user&targetId=${id}`,
  );
  expect(api.sent(auditApi.list)[0]?.query).toMatchObject({ targetType: 'user', targetId: id });
  expect(screen.queryByRole('button', { name: 'Block' })).not.toBeInTheDocument();
});

it('blocks with a reason; a refusal keeps the dialog and the reason', async () => {
  const { user, api } = await openUser('admin');
  api.on(usersApi.block, problem('last_owner', 409));
  await user.click(await screen.findByRole('button', { name: 'Block' }));
  const dialog = await screen.findByRole('alertdialog', { name: 'Block Bob?' });
  const confirm = within(dialog).getByRole('button', { name: 'Block' });
  const reason = within(dialog).getByRole('textbox', { name: /Reason/ });

  await user.type(reason, 'no{Enter}');
  expect(confirm).toHaveAttribute('aria-disabled', 'true');
  expect(api.sent(usersApi.block)).toEqual([]);

  await user.type(reason, ' spam{Enter}');
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Detail of last_owner.');
  expect(reason).toHaveValue('no spam');

  const after: UserDetail = { ...bob, status: 'blocked' };
  api.on(usersApi.block, () => {
    api.on(usersApi.get, after);
    return after;
  });
  await user.click(confirm);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(api.sent(usersApi.block).at(-1)).toMatchObject({ params: { id }, body: { reason: 'no spam' } });
  expect(await screen.findByText('User blocked')).toBeVisible();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Unblock' })).toHaveFocus());
});

it('explains why a stronger account cannot be changed', async () => {
  const { user } = await openUser('admin', { roles: ['owner'] });
  const block = await screen.findByRole('button', { name: 'Block' });
  expect(block).toHaveAttribute('aria-disabled', 'true');
  expect(block).toHaveAccessibleDescription(/rights that you do not have/);
  await user.click(block);
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('does not offer to block the own account', async () => {
  await openUser('owner', { id: '01900000-0000-7000-8000-000000000001', roles: ['owner'] });
  expect(await screen.findByRole('button', { name: 'Block' })).toHaveAccessibleDescription(
    'You cannot block your own account.',
  );
  expect(screen.getByRole('button', { name: 'Sign out everywhere' })).not.toHaveAttribute('aria-disabled');
});

it('offers only the roles the administrator may give', async () => {
  const { user, api } = await openUser('admin');
  api.on(usersApi.setRoles, { ...bob, roles: ['user', 'support'] });
  await user.click(await screen.findByRole('button', { name: 'Change roles' }));
  const dialog = await screen.findByRole('alertdialog', { name: 'Roles of Bob' });
  expect(within(dialog).getByRole('checkbox', { name: 'Owner' })).toBeDisabled();
  await user.type(within(dialog).getByRole('textbox', { name: /Reason/ }), 'Joined support');
  const save = within(dialog).getByRole('button', { name: 'Save roles' });
  expect(save).toHaveAttribute('aria-disabled', 'true');

  await user.click(within(dialog).getByRole('checkbox', { name: 'User' }));
  expect(within(dialog).getByText('Pick at least one role')).toBeVisible();
  await user.click(within(dialog).getByRole('checkbox', { name: 'User' }));
  await user.click(within(dialog).getByRole('checkbox', { name: 'Support' }));
  await user.click(save);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(api.sent(usersApi.setRoles)[0]?.body).toEqual({ roles: ['user', 'support'], reason: 'Joined support' });
});
