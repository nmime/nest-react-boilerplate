import { Alert } from '@app/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import { type DefaultValues, type FieldValues, type Path, useForm, type UseFormReturn } from 'react-hook-form';
import type { z } from 'zod';
import { useErrorMessage } from '../error-message';
import type { LibraryKey } from '../i18n/i18n';
import { useI18n } from '../i18n/i18n-provider';

type Texts = (key: LibraryKey, params?: Record<string, number>) => string;

function describeIssue(t: Texts, issue: z.core.$ZodRawIssue): string {
  if (issue.code === 'too_small') {
    return issue.minimum === 1 ? t('validation.required') : t('validation.tooShort', { min: Number(issue.minimum) });
  }
  if (issue.code === 'too_big') return t('validation.tooLong', { max: Number(issue.maximum) });
  if (issue.code === 'invalid_format' && issue.format === 'email') return t('validation.email');
  return t('validation.invalid');
}

/**
 * A form checked with the request schema of the endpoint it is sent to, with messages in the language of the app.
 * `values` are what is saved now. When that changes, fields nobody has touched follow and the others keep their text.
 */
export function useZodForm<Input extends FieldValues, Output>(
  schema: z.ZodType<Output, Input>,
  values: DefaultValues<Input>,
): UseFormReturn<Input, unknown, Output> {
  const { translator: t } = useI18n();
  const form = useForm<Input, unknown, Output>({
    defaultValues: values,
    resolver: zodResolver(schema, { error: (issue) => describeIssue(t, issue) }),
  });
  const { reset, trigger, formState } = form;

  const saved = JSON.stringify(values);
  const followed = useRef(saved);
  useEffect(() => {
    if (saved === followed.current) return;
    followed.current = saved;
    const next = JSON.parse(saved) as DefaultValues<Input>;
    const keep = { keepErrors: true, keepIsSubmitted: true, keepSubmitCount: true };
    reset(next as Input, { ...keep, keepDirtyValues: true });
    // The first call forgets that the form still has changes; this one compares again.
    reset(next as Input, { ...keep, keepValues: true });
  }, [saved, reset]);

  const { errors } = formState;
  const language = useRef(t);
  useEffect(() => {
    if (language.current === t) return;
    language.current = t;
    const invalid = Object.keys(errors) as Path<Input>[];
    if (invalid.length > 0) void trigger(invalid);
  }, [t, errors, trigger]);

  return form;
}

/**
 * The submit handler of a form that stays open. After `save`, what was sent is the saved state, and what was typed
 * meanwhile stays as an unsaved change. When `save` rejects nothing changes: show the error of its mutation.
 */
export function submitTo<Input extends FieldValues, Output extends Input>(
  { getValues, handleSubmit, reset, setValue }: UseFormReturn<Input, unknown, Output>,
  save: (content: Output) => Promise<unknown>,
) {
  return handleSubmit(async (content) => {
    // A copy, because the form changes its nested values in place.
    const sent = JSON.parse(JSON.stringify(getValues())) as Input;
    try {
      await save(content);
    } catch {
      return;
    }
    const now = { ...getValues() };
    reset(content, { keepFieldsRef: true });
    for (const name of Object.keys(now) as Path<Input>[]) {
      if (JSON.stringify(now[name]) !== JSON.stringify(sent[name])) setValue(name, now[name], { shouldDirty: true });
    }
  });
}

/** Why the form could not be sent. Its mutation has `silentError`, or the reason would also appear as a toast. */
export function FormError({ error }: { error: Error | null }) {
  const describe = useErrorMessage();
  return error && <Alert>{describe(error)}</Alert>;
}
