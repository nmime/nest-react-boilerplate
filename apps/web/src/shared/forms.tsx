import { type MessageKey, useErrorMessage, useI18n } from '@app/client';
import type { Translator } from '@app/i18n';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { type FieldValues, useForm, type UseFormProps } from 'react-hook-form';
import type { z } from 'zod';

function describeIssue(t: Translator<MessageKey>, issue: z.core.$ZodRawIssue): string {
  if (issue.code === 'too_small') {
    return issue.minimum === 1 ? t('validation.required') : t('validation.tooShort', { min: Number(issue.minimum) });
  }
  if (issue.code === 'too_big') return t('validation.tooLong', { max: Number(issue.maximum) });
  if (issue.code === 'invalid_format' && issue.format === 'email') return t('validation.email');
  return t('validation.invalid');
}

/** A form checked with the request schema of the endpoint it is sent to, with messages in the language of the app. */
export function useZodForm<Input extends FieldValues, Output>(
  schema: z.ZodType<Output, Input>,
  options: Omit<UseFormProps<Input, unknown, Output>, 'resolver'>,
) {
  const { t } = useI18n();
  return useForm<Input, unknown, Output>({
    ...options,
    resolver: zodResolver(schema, { error: (issue) => describeIssue(t, issue) }),
  });
}

export function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex gap-2 rounded-md bg-destructive-soft px-3 py-2 text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Why the form could not be sent. Its mutation has `silentError`, or the reason would also appear as a toast. */
export function FormError({ error }: { error: Error | null }) {
  const describe = useErrorMessage();
  return error && <Alert>{describe(error)}</Alert>;
}
