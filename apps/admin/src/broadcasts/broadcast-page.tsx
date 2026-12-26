import { QueryBoundary, useApiMutation, useApiQuery, useI18n, useSession } from '@app/client';
import { auditApi, type Broadcast, broadcastsApi } from '@app/contracts';
import { Button, Card, CardContent, CardHeader, toast } from '@app/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { ActionDialog } from '../shared/action-dialog';
import { BroadcastStatusBadge } from '../shared/labels';
import { BackLink, Facts, noValue, Page, Time } from '../shared/page';
import { useAudience } from './audience';
import { BroadcastForm, contentOf, MessagePreview } from './broadcast-form';

const route = getRouteApi('/console/broadcasts/$id');
const invalidates = [broadcastsApi.get, broadcastsApi.list, auditApi.list];

export function BroadcastPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const { id } = route.useParams();
  const query = useApiQuery(
    broadcastsApi.get,
    { params: { id } },
    {
      refetchInterval: ({ state }) => state.data?.status === 'sending' && 2000,
      // Several people work on one draft: whoever edits it starts from the newest text.
      refetchOnMount: 'always',
      refetchOnWindowFocus: 'always',
    },
  );
  const broadcast = query.data;
  return (
    <Page
      title={broadcast?.title ?? t('broadcast.fallbackTitle')}
      status={broadcast && <BroadcastStatusBadge status={broadcast.status} />}
      back={<BackLink to="/broadcasts">{t('broadcast.back')}</BackLink>}
      actions={broadcast?.status === 'sending' && can('broadcasts:write') && <CancelButton id={id} />}
    >
      <QueryBoundary query={query}>
        {(loaded) =>
          loaded.status === 'draft' && can('broadcasts:write') ? (
            <Draft broadcast={loaded} refresh={query.refetch} />
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <Delivery broadcast={loaded} />
              <MessagePreview title={loaded.title} body={loaded.body} />
            </div>
          )
        }
      </QueryBoundary>
    </Page>
  );
}

function Draft({ broadcast, refresh }: { broadcast: Broadcast; refresh: () => Promise<unknown> }) {
  const { t } = useI18n();
  const audience = useAudience();
  const navigate = useNavigate();
  const [open, setOpen] = useState<'send' | 'remove' | null>(null);
  const [checking, setChecking] = useState(false);
  const unsavedId = useId();
  const params = { id: broadcast.id };
  const update = useApiMutation(broadcastsApi.update, {
    invalidates: [broadcastsApi.get, broadcastsApi.list],
    silentError: true,
    onSuccess: () => toast.success(t('broadcast.saved')),
  });
  const close = () => setOpen(null);
  // What goes out is what the API has, which a colleague may have changed since this page was opened.
  const askToSend = async () => {
    setChecking(true);
    await refresh();
    setChecking(false);
    setOpen('send');
  };
  return (
    <>
      <BroadcastForm
        content={contentOf(broadcast)}
        onSave={(body) => update.mutateAsync({ params, body })}
        pending={update.isPending}
        error={update.error}
        actions={(unsaved) => (
          <>
            <Button
              aria-disabled={unsaved}
              aria-describedby={unsaved ? unsavedId : undefined}
              pending={checking}
              onClick={() => void askToSend()}
            >
              {t('broadcast.send')}
            </Button>
            <Button variant="ghost" onClick={() => setOpen('remove')}>
              {t('broadcast.remove')}
            </Button>
            {unsaved && (
              <p id={unsavedId} className="text-muted-foreground">
                {t('broadcast.saveFirst')}
              </p>
            )}
          </>
        )}
      />
      {open === 'send' && (
        <ActionDialog
          endpoint={broadcastsApi.send}
          request={() => ({ params })}
          invalidates={invalidates}
          title={t('broadcast.send.title', { title: broadcast.title })}
          description={t('broadcast.send.text')}
          confirmLabel={t('broadcast.send.confirm')}
          done={t('broadcast.send.done')}
          onClose={close}
        >
          <Facts
            items={[
              [t('broadcast.audience'), audience.people(broadcast.audience.locale)],
              [t('broadcast.channels'), audience.channels(broadcast.channels)],
            ]}
          />
        </ActionDialog>
      )}
      {open === 'remove' && (
        <ActionDialog
          endpoint={broadcastsApi.remove}
          request={() => ({ params })}
          invalidates={[broadcastsApi.list, auditApi.list]}
          destructive
          title={t('broadcast.remove.title', { title: broadcast.title })}
          description={t('broadcast.remove.text')}
          confirmLabel={t('broadcast.remove')}
          done={t('broadcast.remove.done')}
          onClose={close}
          onDone={() => void navigate({ to: '/broadcasts', replace: true, ignoreBlocker: true })}
        />
      )}
    </>
  );
}

function CancelButton({ id }: { id: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('broadcast.cancel')}
      </Button>
      {open && (
        <ActionDialog
          endpoint={broadcastsApi.cancel}
          request={() => ({ params: { id } })}
          invalidates={invalidates}
          destructive
          title={t('broadcast.cancel.title')}
          description={t('broadcast.cancel.text')}
          confirmLabel={t('broadcast.cancel')}
          done={t('broadcast.cancel.done')}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Delivery({ broadcast }: { broadcast: Broadcast }) {
  const { t } = useI18n();
  const audience = useAudience();
  const { deliveries, startedAt, finishedAt, status } = broadcast;
  const { total, delivered, failed } = deliveries;
  const time = (value: string | null) => (value ? <Time value={value} exact /> : noValue);
  return (
    <Card>
      <CardHeader title={t('broadcast.delivery')} />
      <CardContent className="grid gap-4">
        {status !== 'draft' && (
          <Progress
            label={t('broadcast.progress', audience.counts(deliveries))}
            done={delivered + failed}
            total={total}
          />
        )}
        <Facts
          items={[
            [t('broadcast.audience'), audience.people(broadcast.audience.locale)],
            [t('broadcast.channels'), audience.channels(broadcast.channels)],
            [t('broadcasts.created'), time(broadcast.createdAt)],
            [t('broadcast.started'), time(startedAt)],
            [t('broadcast.finished'), time(finishedAt)],
          ]}
        />
      </CardContent>
    </Card>
  );
}

function Progress({ label, done, total }: { label: string; done: number; total: number }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className="grid gap-1.5">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 overflow-hidden rounded-full bg-accent"
      >
        <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-muted-foreground tabular-nums">{label}</p>
    </div>
  );
}
