import { useApiMutation, useI18n } from '@app/client';
import { authApi, meApi } from '@app/contracts';
import { Button, Field, Input } from '@app/ui';
import { getRouteApi, Link } from '@tanstack/react-router';
import { Alert, FormError, useZodForm } from '../shared/forms';
import { AuthCard } from './auth-layout';

const route = getRouteApi('/linked/reset-password');

export function ResetPage() {
  const { t } = useI18n();
  const { token } = route.useSearch();
  // Every session ends, so the one of this browser has to be asked for again.
  const reset = useApiMutation(authApi.resetPassword, { silentError: true, invalidates: [meApi.get] });
  const { register, handleSubmit, formState } = useZodForm(
    authApi.resetPassword.schemas.body.pick({ password: true }),
    {
      defaultValues: { password: '' },
    },
  );

  if (reset.isSuccess) {
    return (
      <AuthCard title={t('auth.reset.done')} description={t('auth.reset.doneDescription')}>
        <Button asChild>
          <Link to="/sign-in">{t('auth.signIn.submit')}</Link>
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t('auth.reset.title')} footer={<Link to="/forgot-password">{t('auth.reset.newLink')}</Link>}>
      <FormError error={reset.error} />
      {token ? (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={handleSubmit(({ password }) => reset.mutate({ body: { token, password } }))}
        >
          <Field
            label={t('field.newPassword')}
            hint={!formState.errors.password && t('field.passwordHint')}
            error={formState.errors.password?.message}
          >
            <Input type="password" autoComplete="new-password" {...register('password')} />
          </Field>
          <Button type="submit" pending={reset.isPending}>
            {t('auth.reset.submit')}
          </Button>
        </form>
      ) : (
        <Alert>{t('errors.token_invalid')}</Alert>
      )}
    </AuthCard>
  );
}
