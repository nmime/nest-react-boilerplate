import { QueryBoundary, useApiQuery, useI18n } from '@app/client';
import { auditApi } from '@app/contracts';
import { Card, CardContent, CardHeader } from '@app/ui';
import { Link } from '@tanstack/react-router';
import { Time } from '../shared/page';
import { useEventLabels } from './event-labels';

interface RecentEventsProps {
  title: string;
  filter?: { targetType: string; targetId: string };
}

/** The latest entries of the audit log, with a link to all of them. */
export function RecentEvents({ title, filter = undefined }: RecentEventsProps) {
  const { t } = useI18n();
  const labels = useEventLabels();
  const query = useApiQuery(auditApi.list, { query: { ...filter, limit: 8 } });
  return (
    <Card>
      <CardHeader
        title={title}
        actions={
          <Link to="/audit" search={filter ?? {}} className="text-primary underline underline-offset-4">
            {t('audit.showAll')}
          </Link>
        }
      />
      <CardContent>
        <QueryBoundary query={query} empty={<p className="text-muted-foreground">{t('audit.empty')}</p>}>
          {({ items }) => (
            <ul className="divide-y divide-border">
              {items.map((event) => (
                <li key={event.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                  <span className="min-w-0">
                    <span className="font-medium">{labels.action(event.action)}</span>
                    <span className="text-muted-foreground"> · {labels.actor(event)}</span>
                    {event.reason && <span className="block text-muted-foreground">{event.reason}</span>}
                  </span>
                  <span className="text-muted-foreground">
                    <Time value={event.createdAt} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </QueryBoundary>
      </CardContent>
    </Card>
  );
}
