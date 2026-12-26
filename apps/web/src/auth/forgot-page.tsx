import { useApiMutation, useI18n } from '@app/client';
import { authApi } from '@app/contracts';
import { Button, Field, Input } from '@app/ui';
import { Link } from '@tanstack/react-router';
import { FormError, useZodForm } from '../shared/forms';
import { AuthCard } from './auth-layout';

export function ForgotPage() {
  const { t } = useI18n();
  const send = useApiMutation(authApi.forgotPassword, { silentError: true });
  const { register, handleSubmit, formState } = useZodForm(authApi.forgotPassword.schemas.body, {
    defaultValues: { email: '' },
  });
  const back = <Link to="/sign-in">{t('auth.backToSignIn')}</Link>;

  if (send.isSuccess) {
    return (
      <AuthCard title={t('auth.inbox.title')} footer={back}>
        <p>{t('auth.forgot.sent', { email: send.variables.body.email })}</p>
        <Button variant="secondary" onClick={() => send.reset()}>
          {t('auth.forgot.again')}
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('auth.forgot.title')} description={t('auth.forgot.description')} footer={back}>
      <FormError error={send.error} />
      <form noValidate className="grid gap-4" onSubmit={handleSubmit((body) => send.mutate({ body }))}>
        <Field label={t('field.email')} error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Button type="submit" pending={send.isPending}>
          {t('auth.forgot.submit')}
        </Button>
      </form>
    </AuthCard>
  );
}
