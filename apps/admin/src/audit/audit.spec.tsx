import { page } from '@app/client/testing';
import { auditApi, type AuditEvent } from '@app/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { asRole } from '../testing/accounts';
import { renderApp } from '../testing/render-app';

const actorId = '01900000-0000-7000-8000-000000000001';
const event = (patch: Partial<AuditEvent>): AuditEvent => ({
  id: '01900000-0000-7000-8000-000000000101',
  actor: { id: actorId, displayName: 'Ann', email: null },
  action: 'user.roles_changed',
  targetType: 'user',
  targetId: '01900000-0000-7000-8000-000000000042',
  reason: 'Joined support',
  before: { roles: ['user'], status: 'active' },
  after: { roles: ['user', 'support'], status: 'active' },
  requestId: 'r-1',
  createdAt: '2026-02-02T10:00:00.000Z',
  ...patch,
});
const unknown = event({
  id: '01900000-0000-7000-8000-000000000102',
  actor: null,
  action: 'invoice.voided',
  targetType: 'invoice',
});

it('names known actions, falls back to the raw name, and shows what changed', async () => {
  asRole('support').on(auditApi.list, page([event({}), unknown]));
  const { user, url } = await renderApp('/audit');
  expect(await screen.findByRole('row', { name: /invoice\.voided System/ })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Roles changed' }));
  const sheet = await screen.findByRole('dialog', { name: 'Roles changed' });
  const roles = within(sheet).getByRole('row', { name: /^roles/ });
  expect(
    within(roles)
      .getAllByRole('cell')
      .map(({ textContent }) => textContent),
  ).toEqual(['["user"]', '["user","support"]']);

  await user.click(within(sheet).getByRole('button', { name: 'All by this person' }));
  await waitFor(() => expect(url()).toBe(`/audit?actorId=${actorId}`));
  await waitFor(() => expect(sheet).not.toBeInTheDocument());
  await user.click(screen.getByRole('button', { name: 'Remove filter: Done by' }));
  await waitFor(() => expect(url()).toBe('/audit'));
});

it('filters by whole days and accepts an action without a name from a link', async () => {
  const api = asRole('support').on(auditApi.list, page([event({})]));
  const { router } = await renderApp('/audit?action=invoice.voided&from=yesterday');
  expect(await screen.findByRole('combobox', { name: 'Action' })).toHaveTextContent('invoice.voided');
  expect(api.sent(auditApi.list)[0]?.query).toEqual({ action: 'invoice.voided' });

  fireEvent.change(screen.getByLabelText('From'), { target: { value: '0202-03-01' } });
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-01' } });
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-01' } });
  await waitFor(() =>
    expect(router.state.location.search).toEqual({
      action: 'invoice.voided',
      from: new Date(2026, 2, 1).toISOString(),
      to: new Date(2026, 2, 2).toISOString(),
    }),
  );
  expect(screen.getByLabelText('To')).toHaveValue('2026-03-01');
});
