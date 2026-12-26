import { useApiMutation, useI18n } from '@app/client';
import { notesApi } from '@app/contracts';
import { toast } from '@app/ui';
import { useNavigate } from '@tanstack/react-router';
import { Page } from '../shell/page';
import { BackToNotes, NoteForm } from './note-form';

export function NewNotePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useApiMutation(notesApi.create, {
    invalidates: [notesApi.list],
    silentError: true,
    onSuccess: async ({ id }) => {
      toast.success(t('notes.created'));
      // The form still counts as changed here, and "back" should lead to the list, not to an empty form.
      await navigate({ to: '/notes/$id', params: { id }, replace: true, ignoreBlocker: true });
    },
  });
  return (
    <Page title={t('notes.new')} back={<BackToNotes />}>
      <NoteForm onSave={(body) => create.mutateAsync({ body })} pending={create.isPending} error={create.error} />
    </Page>
  );
}
