import { useI18n, useSession } from '@app/client';
import type { AuditEvent } from '@app/contracts';
import { Button, cn, Sheet } from '@app/ui';
import { Link } from '@tanstack/react-router';
import { Facts, noValue, Time } from '../shared/page';
import { useEventLabels } from './event-labels';

interface EventSheetProps {
  event: AuditEvent;
  onFilter: (filter: { actorId?: string; targetType?: string; targetId?: string }) => void;
  onClose: () => void;
}

export function EventSheet({ event, onFilter, onClose }: EventSheetProps) {
  const { t } = useI18n();
  const { can } = useSession();
  const labels = useEventLabels();
  const { actor, targetType, targetId } = event;
  const facts = [
    [t('audit.time'), <Time key="time" value={event.createdAt} exact />],
    [t('audit.actor'), labels.actor(event)],
    [
      t('audit.target'),
      <span key="target" className="grid break-all">
        {labels.targetType(targetType)}
        {targetType === 'user' && can('users:read') ? (
          <Link to="/users/$id" params={{ id: targetId }} className="text-primary underline underline-offset-4">
            <code className="text-xs">{targetId}</code>
          </Link>
        ) : (
          <code className="text-xs">{targetId}</code>
        )}
      </span>,
    ],
    [t('audit.reason'), event.reason ?? noValue],
    [t('audit.requestId'), event.requestId ? <code key="request">{event.requestId}</code> : noValue],
  ] as const;
  return (
    <Sheet
      open
      onOpenChange={onClose}
      title={labels.action(event.action)}
      closeLabel={t('common.close')}
      footer={
        <>
          {actor && (
            <Button variant="secondary" size="sm" onClick={() => onFilter({ actorId: actor.id })}>
              {t('audit.sameActor')}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => onFilter({ targetType, targetId })}>
            {t('audit.sameTarget')}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <Facts items={facts} />
        <Changes before={event.before} after={event.after} />
      </div>
    </Sheet>
  );
}

const textOf = (value: unknown) => (typeof value === 'string' ? value : (JSON.stringify(value) ?? ''));

function Changes({ before, after }: Pick<AuditEvent, 'before' | 'after'>) {
  const { t } = useI18n();
  const fields = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  if (fields.length === 0) return <p className="text-muted-foreground">{t('audit.noChanges')}</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table aria-label={t('audit.changes')} className="w-full text-left text-xs">
        <thead className="bg-muted text-muted-foreground">
          <tr>
            {[t('audit.field'), t('audit.before'), t('audit.after')].map((header) => (
              <th key={header} scope="col" className="px-3 py-2 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => {
            const [from, to] = [textOf(before?.[field]), textOf(after?.[field])];
            const changed = from !== to;
            return (
              <tr key={field} className="border-t border-border align-top">
                <th scope="row" className="px-3 py-2 font-medium">
                  {field}
                </th>
                <td className={cn('px-3 py-2 whitespace-pre-wrap', changed && 'bg-destructive-soft')}>{from}</td>
                <td className={cn('px-3 py-2 whitespace-pre-wrap', changed && 'bg-success-soft')}>{to}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
