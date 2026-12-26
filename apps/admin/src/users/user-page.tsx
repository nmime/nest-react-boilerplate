import { QueryBoundary, useApiQuery, useI18n, useSession } from '@app/client';
import { type UserDetail, usersApi } from '@app/contracts';
import { localeNames } from '@app/i18n';
import { Badge, Card, CardContent, CardHeader } from '@app/ui';
import { getRouteApi } from '@tanstack/react-router';
import { RecentEvents } from '../audit/recent-events';
import { RoleBadges, UserStatusBadge } from '../shared/labels';
import { BackLink, Facts, Page, Time } from '../shared/page';
import { UserActions } from './user-actions';

const route = getRouteApi('/console/users/$id');

export function UserPage() {
  const { t } = useI18n();
  const { id } = route.useParams();
  const query = useApiQuery(usersApi.get, { params: { id } });
  const user = query.data;
  return (
    <Page
      title={user?.displayName ?? t('user.title')}
      status={user && <UserStatusBadge status={user.status} />}
      back={<BackLink to="/users">{t('user.back')}</BackLink>}
    >
      <QueryBoundary query={query}>{(loaded) => <UserSections user={loaded} />}</QueryBoundary>
    </Page>
  );
}

function UserSections({ user }: { user: UserDetail }) {
  const { t } = useI18n();
  const { can } = useSession();
  const profile = [
    [t('users.email'), <Email key="email" user={user} />],
    [t('users.roles'), <RoleBadges key="roles" granted={user.roles} />],
    [t('user.language'), localeNames[user.locale]],
    [t('users.created'), <Time key="created" value={user.createdAt} exact />],
    [t('user.id'), <code key="id">{user.id}</code>],
  ] as const;
  const access = [
    [t('user.password'), user.hasPassword ? t('user.passwordSet') : t('user.passwordNone')],
    ...user.connections.map(
      ({ provider, label, createdAt }) =>
        [
          t(`provider.${provider}`),
          <span key={provider} className="flex flex-wrap gap-x-2">
            {label ?? t('user.connected')}
            <span className="text-muted-foreground">
              <Time value={createdAt} exact />
            </span>
          </span>,
        ] as const,
    ),
    [t('user.sessions'), t('user.sessionCount', { count: user.activeSessions })],
    [t('users.lastSeen'), user.lastSeenAt ? <Time key="seen" value={user.lastSeenAt} exact /> : t('users.noSession')],
  ] as const;
  return (
    <div className="grid gap-5">
      <UserActions user={user} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('user.profile')} />
          <CardContent>
            <Facts items={profile} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={t('user.access')} />
          <CardContent>
            <Facts items={access} />
          </CardContent>
        </Card>
      </div>
      {can('audit:read') && (
        <RecentEvents title={t('user.events')} filter={{ targetType: 'user', targetId: user.id }} />
      )}
    </div>
  );
}

function Email({ user }: { user: UserDetail }) {
  const { t } = useI18n();
  if (!user.email) return t('users.noEmail');
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="min-w-0">{user.email}</span>
      {!user.emailVerified && <Badge tone="warning">{t('user.emailUnverified')}</Badge>}
    </span>
  );
}
