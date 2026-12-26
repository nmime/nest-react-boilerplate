import { QueryBoundary, useApiMutation, useApiQuery, useFormatters, useI18n } from '@app/client';
import { meApi, type Session } from '@app/contracts';
import { Badge, Button, Card, CardFooter, CardHeader, toast } from '@app/ui';
import { deviceName } from './device';

function SessionRow({ session }: { session: Session }) {
  const { t } = useI18n();
  const { dateTime, relative } = useFormatters();
  const revoke = useApiMutation(meApi.revokeSession, { invalidates: [meApi.sessions] });
  const { id, current, ip, userAgent, lastSeenAt } = session;
  const device = deviceName(userAgent) ?? t('settings.sessions.unknownDevice');
  return (
    <li className="flex items-center gap-3 border-t border-border px-4 py-3 first:border-t-0 sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
          {device}
          {current && <Badge tone="success">{t('settings.sessions.current')}</Badge>}
        </p>
        <p className="text-muted-foreground">
          <time dateTime={lastSeenAt} title={dateTime(lastSeenAt)}>
            {t('settings.sessions.lastSeen', { time: relative(lastSeenAt) })}
          </time>
          {ip && ` · ${ip}`}
        </p>
      </div>
      {!current && (
        <Button
          variant="secondary"
          size="sm"
          pending={revoke.isPending}
          aria-label={t('settings.sessions.revokeNamed', { device })}
          onClick={() => revoke.mutate({ params: { id } })}
        >
          {t('settings.sessions.revoke')}
        </Button>
      )}
    </li>
  );
}

export function SessionSettings() {
  const { t } = useI18n();
  const sessions = useApiQuery(meApi.sessions, {});
  const revokeOthers = useApiMutation(meApi.revokeOtherSessions, {
    invalidates: [meApi.sessions],
    onSuccess: () => void toast.success(t('settings.sessions.othersRevoked')),
  });
  return (
    <Card>
      <CardHeader
        className="pb-4"
        title={t('settings.sessions.heading')}
        description={t('settings.sessions.description')}
      />
      <QueryBoundary query={sessions}>
        {({ items }) => (
          <>
            <ul className="border-t border-border">
              {items.map((session) => (
                <SessionRow key={session.id} session={session} />
              ))}
            </ul>
            {items.length > 1 && (
              <CardFooter>
                <Button variant="secondary" pending={revokeOthers.isPending} onClick={() => revokeOthers.mutate()}>
                  {t('settings.sessions.revokeOthers')}
                </Button>
              </CardFooter>
            )}
          </>
        )}
      </QueryBoundary>
    </Card>
  );
}
