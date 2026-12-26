import { QueryBoundary, useApiMutation, useApiQuery, useFormatters, useI18n } from '@app/client';
import { type Note, notesApi } from '@app/contracts';
import { toast } from '@app/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { Page } from '../shell/page';
import { DeleteNote } from './delete-note';
import { BackToNotes, NoteForm } from './note-form';

const route = getRouteApi('/account/notes/$id');

function EditNote({ note }: { note: Note }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const update = useApiMutation(notesApi.update, {
    invalidates: [notesApi.list, notesApi.get],
    silentError: true,
    onSuccess: () => void toast.success(t('notes.saved')),
  });
  return (
    <NoteForm
      note={note}
      onSave={(body) => update.mutateAsync({ params: { id: note.id }, body })}
      pending={update.isPending}
      error={update.error}
      actions={
        <DeleteNote note={note} onDeleted={() => navigate({ to: '/notes', replace: true, ignoreBlocker: true })} />
      }
    />
  );
}

export function NotePage() {
  const { t } = useI18n();
  const { dateTime } = useFormatters();
  const { id } = route.useParams();
  // It may have been changed on another device: whoever edits it starts from the newest text.
  const note = useApiQuery(
    notesApi.get,
    { params: { id } },
    { refetchOnMount: 'always', refetchOnWindowFocus: 'always' },
  );
  return (
    <Page
      title={t('notes.edit')}
      description={note.data && t('notes.savedAt', { time: dateTime(note.data.updatedAt) })}
      back={<BackToNotes />}
    >
      {/* The key gives another note a form of its own. */}
      <QueryBoundary query={note}>{(data) => <EditNote key={data.id} note={data} />}</QueryBoundary>
    </Page>
  );
}
