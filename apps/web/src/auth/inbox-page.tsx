import { useApiMutation, useI18n } from '@app/client';
import { authApi } from '@app/contracts';
import { Button, Field, Input } from '@app/ui';
import { Link, useLocation } from '@tanstack/react-router';
import { FormError, useZodForm } from '../shared/forms';
import { AuthCard } from './auth-layout';

/** After registering, or when the confirmation link is needed again. */
export function InboxPage() {
  const { t } = useI18n();
  const email = useLocation({ select: ({ state }) => state.email });
  const resend = useApiMutation(authApi.resendVerification, { silentError: true });
  const { register, handleSubmit, formState } = useZodForm(authApi.resendVerification.schemas.body, {
    defaultValues: { email: email ?? '' },
  });

  return (
    <AuthCard
      title={t('auth.inbox.title')}
      description={email ? t('auth.inbox.sentTo', { email }) : t('auth.inbox.sent')}
      footer={<Link to="/sign-in">{t('auth.backToSignIn')}</Link>}
    >
      <FormError error={resend.error} />
      <form noValidate className="grid gap-4" onSubmit={handleSubmit((body) => resend.mutate({ body }))}>
        <Field label={t('field.email')} hint={t('auth.inbox.hint')} error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Button type="submit" variant="secondary" pending={resend.isPending}>
          {t('auth.inbox.resend')}
        </Button>
        <p role="status" className="text-center text-success empty:hidden">
          {resend.isSuccess && t('auth.inbox.resent')}
        </p>
      </form>
    </AuthCard>
  );
}
