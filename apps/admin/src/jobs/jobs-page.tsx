import { useApiMutation, useApiQuery, useI18n, useSession } from '@app/client';
import { auditApi, type Job, jobsApi, jobStates } from '@app/contracts';
import { Button, type Column, Sheet, toast } from '@app/ui';
import { keepPreviousData } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { useState } from 'react';
import { JobStateBadge } from '../shared/labels';
import { Filters, ListTable, SelectFilter, useListSearch } from '../shared/list-page';
import { Facts, noValue, Page, Time } from '../shared/page';

const route = getRouteApi('/console/jobs');
const refetchInterval = 10_000;

export function JobsPage() {
  const { t } = useI18n();
  const search = route.useSearch();
  const { setFilters } = useListSearch();
  const [selected, setSelected] = useState<Job | null>(null);
  const stats = useApiQuery(jobsApi.stats, {}, { refetchInterval });
  const query = useApiQuery(jobsApi.list, { query: search }, { placeholderData: keepPreviousData, refetchInterval });
  // The row keeps changing while its details are open.
  const job = selected && (query.data?.items.find(({ id }) => id === selected.id) ?? selected);
  const names = [...new Set([...(stats.data?.names ?? []), ...(search.name ? [search.name] : [])])];

  const columns: Column<Job>[] = [
    { key: 'name', header: t('jobs.name'), cell: ({ name }) => <span className="block text-left">{name}</span> },
    { key: 'state', header: t('jobs.state'), cell: ({ state }) => <JobStateBadge state={state} /> },
    { key: 'attempts', header: t('jobs.attempts'), align: 'end', cell: ({ attempts }) => attempts },
    {
      key: 'error',
      header: t('jobs.lastError'),
      cell: ({ lastError }) => <span className="line-clamp-2 sm:max-w-80">{lastError ?? noValue}</span>,
    },
    { key: 'created', header: t('jobs.created'), cell: ({ createdAt }) => <Time value={createdAt} /> },
    {
      key: 'retry',
      header: t('jobs.retry'),
      headerHidden: true,
      align: 'end',
      cell: (row) => <RetryButton job={row} />,
    },
  ];

  return (
    <Page title={t('nav.jobs')} description={t('jobs.text')}>
      <Filters>
        <SelectFilter
          label={t('jobs.state')}
          value={search.state}
          options={jobStates.map((value) => ({
            value,
            label: t('jobs.stateCount', { state: t(`jobState.${value}`), count: stats.data?.byState[value] ?? 0 }),
          }))}
          onChange={(state) => setFilters({ state })}
        />
        <SelectFilter
          label={t('jobs.name')}
          value={search.name}
          options={names.map((value) => ({ value, label: value }))}
          onChange={(name) => setFilters({ name })}
        />
      </Filters>
      <ListTable
        query={query}
        label={t('nav.jobs')}
        columns={columns}
        rowLink={(row) => <button type="button" onClick={() => setSelected(row)} />}
        emptyTitle={t('jobs.empty')}
      />
      {job && <JobSheet job={job} onClose={() => setSelected(null)} />}
    </Page>
  );
}

function RetryButton({ job }: { job: Job }) {
  const { t } = useI18n();
  const { can } = useSession();
  const retry = useApiMutation(jobsApi.retry, {
    invalidates: [jobsApi.list, jobsApi.stats, auditApi.list],
    onSuccess: () => toast.success(t('jobs.retried')),
  });
  if (job.state !== 'dead' || !can('jobs:write')) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      pending={retry.isPending}
      onClick={() => retry.mutate({ params: { id: job.id } })}
    >
      {t('jobs.retry')}
    </Button>
  );
}

function JobSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useI18n();
  const facts = [
    [t('jobs.state'), <JobStateBadge key="state" state={job.state} />],
    [t('jobs.attempts'), job.attempts],
    [t('jobs.created'), <Time key="created" value={job.createdAt} exact />],
    [t('jobs.runAt'), <Time key="run" value={job.runAt} exact />],
    [t('jobs.finished'), job.finishedAt ? <Time key="finished" value={job.finishedAt} exact /> : noValue],
    [t('jobs.key'), job.key ? <code key="key">{job.key}</code> : noValue],
    [t('jobs.id'), <code key="id">{job.id}</code>],
  ] as const;
  return (
    <Sheet
      open
      onOpenChange={onClose}
      title={job.name}
      closeLabel={t('common.close')}
      footer={job.state === 'dead' && <RetryButton job={job} />}
    >
      <div className="grid gap-5">
        <Facts items={facts} />
        {job.lastError && (
          <section>
            <h3 className="mb-1.5 font-medium">{t('jobs.lastError')}</h3>
            <pre className="rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">{job.lastError}</pre>
          </section>
        )}
        <p className="text-xs text-muted-foreground">{t('jobs.noPayload')}</p>
      </div>
    </Sheet>
  );
}
