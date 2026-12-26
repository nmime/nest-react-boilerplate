import { page, problem } from '@app/client/testing';
import { type Job, jobsApi } from '@app/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { asRole } from '../testing/accounts';
import { renderApp } from '../testing/render-app';

const dead: Job = {
  id: '01900000-0000-7000-8000-000000000201',
  name: 'notifications.email',
  key: 'welcome:42',
  state: 'dead',
  attempts: 8,
  runAt: '2026-02-02T10:00:00.000Z',
  lastError: 'SMTP 550: mailbox unavailable',
  createdAt: '2026-02-02T09:00:00.000Z',
  finishedAt: '2026-02-02T10:00:00.000Z',
};
const stats = { byState: { pending: 0, running: 0, done: 5, dead: 1 }, names: ['notifications.email'] };

it('retries a failed job and reports a refusal', async () => {
  const api = asRole('owner')
    .on(jobsApi.stats, stats)
    .on(jobsApi.list, page([dead]))
    .on(jobsApi.retry, problem('job_not_retryable', 409));
  const { user } = await renderApp('/jobs?state=dead');
  expect(await screen.findByRole('combobox', { name: 'State' })).toHaveTextContent('Failed');
  expect(api.sent(jobsApi.list)[0]?.query).toEqual({ state: 'dead' });

  await user.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('job_not_retryable. Detail of job_not_retryable.')).toBeVisible();

  const waiting: Job = { ...dead, state: 'pending', attempts: 0 };
  api.on(jobsApi.retry, waiting).on(jobsApi.list, page([waiting]));
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('The job runs again')).toBeVisible();
  expect(api.sent(jobsApi.retry).at(-1)?.params).toEqual({ id: dead.id });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument());
});

it('shows the error of a job, without retry for somebody who may only read', async () => {
  asRole('support')
    .on(jobsApi.stats, stats)
    .on(jobsApi.list, page([dead]));
  const { user } = await renderApp('/jobs');
  await user.click(await screen.findByRole('button', { name: 'notifications.email' }));
  const sheet = await screen.findByRole('dialog', { name: 'notifications.email' });
  expect(within(sheet).getByText('SMTP 550: mailbox unavailable')).toBeVisible();
  expect(within(sheet).getByText('welcome:42')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Retry', hidden: true })).not.toBeInTheDocument();
});
