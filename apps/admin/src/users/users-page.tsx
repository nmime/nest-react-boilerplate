import { useApiQuery, useI18n } from '@app/client';
import { roles, usersApi, userStatuses, type UserSummary } from '@app/contracts';
import { type Column, SearchField } from '@app/ui';
import { keepPreviousData } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { RoleBadges, UserStatusBadge } from '../shared/labels';
import { Filters, ListTable, SelectFilter, useListSearch } from '../shared/list-page';
import { Page, Time } from '../shared/page';

const route = getRouteApi('/console/users');

export function UsersPage() {
  const { t } = useI18n();
  const search = route.useSearch();
  const { setFilters } = useListSearch();
  const query = useApiQuery(usersApi.list, { query: search }, { placeholderData: keepPreviousData });

  const columns: Column<UserSummary>[] = [
    {
      key: 'name',
      header: t('users.name'),
      cell: ({ displayName, email }) => (
        <span className="grid min-w-0">
          <span className="truncate">{displayName}</span>
          <span className="truncate font-normal text-muted-foreground">{email ?? t('users.noEmail')}</span>
        </span>
      ),
      className: 'sm:max-w-72',
    },
    { key: 'status', header: t('users.status'), cell: ({ status }) => <UserStatusBadge status={status} /> },
    { key: 'roles', header: t('users.roles'), cell: (user) => <RoleBadges granted={user.roles} /> },
    {
      key: 'lastSeen',
      header: t('users.lastSeen'),
      cell: ({ lastSeenAt }) => (lastSeenAt ? <Time value={lastSeenAt} /> : t('users.noSession')),
    },
    { key: 'created', header: t('users.created'), cell: ({ createdAt }) => <Time value={createdAt} exact /> },
  ];

  return (
    <Page title={t('users.title')}>
      <Filters>
        <SearchField
          label={t('users.search')}
          value={search.search ?? ''}
          onSearch={(value) => setFilters({ search: value || undefined })}
        />
        <SelectFilter
          label={t('users.status')}
          value={search.status}
          options={userStatuses.map((value) => ({ value, label: t(`userStatus.${value}`) }))}
          onChange={(status) => setFilters({ status })}
        />
        <SelectFilter
          label={t('users.role')}
          value={search.role}
          options={roles.map((value) => ({ value, label: t(`role.${value}`) }))}
          onChange={(role) => setFilters({ role })}
        />
      </Filters>
      <ListTable
        query={query}
        label={t('users.title')}
        columns={columns}
        rowLink={({ id }) => <Link to="/users/$id" params={{ id }} />}
        emptyTitle={t('users.empty')}
      />
    </Page>
  );
}
