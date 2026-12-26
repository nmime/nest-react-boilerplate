import { useApiMutation, useI18n } from '@app/client';
import { broadcastsApi } from '@app/contracts';
import { toast } from '@app/ui';
import { useNavigate } from '@tanstack/react-router';
import { BackLink, Page } from '../shared/page';
import { BroadcastForm, emptyContent } from './broadcast-form';

export function NewBroadcastPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useApiMutation(broadcastsApi.create, {
    invalidates: [broadcastsApi.list],
    silentError: true,
    onSuccess: ({ id }) => {
      toast.success(t('broadcast.saved'));
      // The form still counts as changed here.
      return navigate({ to: '/broadcasts/$id', params: { id }, replace: true, ignoreBlocker: true });
    },
  });
  return (
    <Page title={t('broadcasts.new')} back={<BackLink to="/broadcasts">{t('broadcast.back')}</BackLink>}>
      <BroadcastForm
        content={emptyContent}
        onSave={(body) => create.mutateAsync({ body })}
        pending={create.isPending}
        error={create.error}
      />
    </Page>
  );
}
