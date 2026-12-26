import { useApiMutation, useAppQueryClient, useErrorMessage, useI18n } from '@app/client';
import { type Note, notesApi } from '@app/contracts';
import { Button, ConfirmDialog, toast } from '@app/ui';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

interface DeleteNoteProps {
  note: Note;
  /** Only the icon, for a row of the list. */
  compact?: boolean;
  onDeleted?: () => Promise<void>;
}

export function DeleteNote({ note, compact = false, onDeleted }: DeleteNoteProps) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const client = useAppQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useApiMutation(notesApi.remove, {
    invalidates: [notesApi.list],
    silentError: true,
    onSuccess: async () => {
      setOpen(false);
      toast.success(t('notes.deleted'));
      await onDeleted?.();
      // Or "back" would open the note again, from the cache.
      client.forget(notesApi.get, { params: { id: note.id } });
    },
  });
  const ask = () => {
    remove.reset();
    setOpen(true);
  };

  return (
    <>
      {compact ? (
        <Button variant="ghost" size="icon" aria-label={t('notes.deleteNamed', { title: note.title })} onClick={ask}>
          <Trash2 aria-hidden />
        </Button>
      ) : (
        <Button variant="secondary" onClick={ask}>
          <Trash2 aria-hidden />
          {t('common.delete')}
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('notes.deleteTitle')}
        description={t('notes.deleteDescription', { title: note.title })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        pending={remove.isPending}
        error={remove.error && describe(remove.error)}
        onConfirm={() => remove.mutate({ params: { id: note.id } })}
      />
    </>
  );
}
