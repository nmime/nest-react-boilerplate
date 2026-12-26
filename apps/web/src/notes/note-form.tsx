import { useI18n } from '@app/client';
import { type Note, noteContentSchema } from '@app/contracts';
import { Button, Card, CardContent, CardFooter, Field, Input, Textarea } from '@app/ui';
import { Link } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import type { z } from 'zod';
import { FormError, useZodForm } from '../shared/forms';
import { UnsavedGuard } from '../shared/unsaved-guard';

export function BackToNotes() {
  const { t } = useI18n();
  return (
    <Link to="/notes" className="-ml-1 inline-flex min-h-11 items-center gap-1 hover:text-foreground sm:min-h-6">
      <ChevronLeft aria-hidden className="size-4" />
      {t('notes.title')}
    </Link>
  );
}

interface NoteFormProps {
  note?: Note;
  /** Rejects when the note could not be saved; the reason then comes back as `error`. */
  onSave: (content: z.output<typeof noteContentSchema>) => Promise<unknown>;
  pending: boolean;
  error: Error | null;
  actions?: ReactNode;
}

export function NoteForm({ note, onSave, pending, error, actions }: NoteFormProps) {
  const { t } = useI18n();
  const { register, handleSubmit, reset, formState } = useZodForm(noteContentSchema, {
    defaultValues: { title: note?.title ?? '', body: note?.body ?? '' },
  });
  const { errors, isDirty } = formState;

  const submit = handleSubmit(async (content) => {
    try {
      await onSave(content);
    } catch {
      return;
    }
    // What is saved is the new starting point; what was typed meanwhile stays.
    reset(content, { keepValues: true });
  });

  return (
    <form noValidate onSubmit={submit} className="max-w-3xl">
      <Card>
        <CardContent className="grid gap-4">
          <FormError error={error} />
          <Field label={t('notes.field.title')} error={errors.title?.message}>
            <Input autoComplete="off" {...register('title')} />
          </Field>
          <Field label={t('notes.field.body')} error={errors.body?.message}>
            <Textarea rows={14} {...register('body')} />
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="submit" pending={pending}>
            {t('common.save')}
          </Button>
          {isDirty && !pending && <span className="text-xs text-muted-foreground">{t('unsaved.mark')}</span>}
          <div className="ml-auto">{actions}</div>
        </CardFooter>
      </Card>
      <UnsavedGuard dirty={isDirty} />
    </form>
  );
}
