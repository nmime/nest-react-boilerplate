import { useApiQuery, useI18n, useSession } from '@app/client';
import { type Broadcast, broadcastsApi, broadcastStatuses } from '@app/contracts';
import { Button, type Column } from '@app/ui';
import { keepPreviousData } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { BroadcastStatusBadge } from '../shared/labels';
import { Filters, ListTable, SelectFilter, useListSearch } from '../shared/list-page';
import { noValue, Page, Time } from '../shared/page';
import { useAudience } from './audience';

const route = getRouteApi('/console/broadcasts');

export function BroadcastsPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const audience = useAudience();
  const search = route.useSearch();
  const { setFilters } = useListSearch();
  const query = useApiQuery(
    broadcastsApi.list,
    { query: search },
    {
      placeholderData: keepPreviousData,
      refetchInterval: ({ state }) => state.data?.items.some(({ status }) => status === 'sending') && 5000,
    },
  );

  const columns: Column<Broadcast>[] = [
    {
      key: 'title',
      header: t('broadcasts.name'),
      cell: ({ title }) => <span className="line-clamp-2">{title}</span>,
      className: 'sm:max-w-80',
    },
    { key: 'status', header: t('broadcasts.status'), cell: ({ status }) => <BroadcastStatusBadge status={status} /> },
    { key: 'audience', header: t('broadcasts.audience'), cell: (row) => audience.short(row) },
    {
      key: 'delivered',
      header: t('broadcasts.delivered'),
      align: 'end',
      cell: ({ status, deliveries }) =>
        status === 'draft' ? noValue : t('broadcasts.deliveredOf', audience.counts(deliveries)),
    },
    { key: 'created', header: t('broadcasts.created'), cell: ({ createdAt }) => <Time value={createdAt} exact /> },
  ];

  return (
    <Page
      title={t('nav.broadcasts')}
      actions={
        can('broadcasts:write') && (
          <Button asChild>
            <Link to="/broadcasts/new">{t('broadcasts.new')}</Link>
          </Button>
        )
      }
    >
      <Filters>
        <SelectFilter
          label={t('broadcasts.status')}
          value={search.status}
          options={broadcastStatuses.map((value) => ({ value, label: t(`broadcastStatus.${value}`) }))}
          onChange={(status) => setFilters({ status })}
        />
      </Filters>
      <ListTable
        query={query}
        label={t('nav.broadcasts')}
        columns={columns}
        rowLink={({ id }) => <Link to="/broadcasts/$id" params={{ id }} />}
        emptyTitle={t('broadcasts.empty')}
      />
    </Page>
  );
}
