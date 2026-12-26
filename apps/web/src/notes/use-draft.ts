import { useEffect } from 'react';
import { type UseFormReturn, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { useCurrentUser } from '../shell/current-user';

const draftSchema = z.object({ title: z.string(), body: z.string() }).partial();
type Draft = z.output<typeof draftSchema>;

function read(key: string): Draft {
  try {
    return draftSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? '{}')).data ?? {};
  } catch {
    return {};
  }
}

function write(key: string, draft: Draft | null): void {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch {
    // Storage is blocked or full: the text then lives only as long as the page.
  }
}

/**
 * Keeps what is typed and not saved for this tab, per account and note. The form comes back with it after the session
 * has ended or the page was reloaded. Returns a function that forgets it.
 */
export function useDraft<Output>(
  { control, setValue, formState }: UseFormReturn<{ title: string; body?: string | undefined }, unknown, Output>,
  noteId = 'new',
): () => void {
  const { id: userId } = useCurrentUser();
  const key = `draft:${userId}:note:${noteId}`;
  const { title, body } = useWatch({ control });
  const { isDirty, dirtyFields } = formState;
  const titleChanged = isDirty && dirtyFields.title;
  const bodyChanged = isDirty && dirtyFields.body;

  useEffect(() => {
    const draft = read(key);
    if (draft.title !== undefined) setValue('title', draft.title, { shouldDirty: true });
    if (draft.body !== undefined) setValue('body', draft.body, { shouldDirty: true });
  }, [key, setValue]);

  useEffect(() => {
    if (titleChanged || bodyChanged) write(key, { ...(titleChanged && { title }), ...(bodyChanged && { body }) });
    else write(key, null);
  }, [key, titleChanged, title, bodyChanged, body]);

  return () => write(key, null);
}
