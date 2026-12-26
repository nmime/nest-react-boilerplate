import { FormError, useApiMutation, useCodeMessage, useI18n, useSession, useZodForm } from '@app/client';
import { authApi } from '@app/contracts';
import { Alert, Button, Field, Input } from '@app/ui';
import { getRouteApi, Link } from '@tanstack/react-router';
import { AuthCard } from './auth-layout';
import { ProviderButtons } from './providers';

const route = getRouteApi('/guest/sign-in');

export function SignInPage() {
  const { t } = useI18n();
  const search = route.useSearch();
  const providerError = useCodeMessage();
  const { status, refresh } = useSession();
  const login = useApiMutation(authApi.login, {
    silentError: true,
    // The guard of this page sees the new session and goes on to `returnTo`.
    onSuccess: async () => {
      if (!(await refresh())) throw new Error('The browser did not keep the session cookie');
    },
  });
  const { register, handleSubmit, getValues, formState } = useZodForm(authApi.login.schemas.body, {
    email: '',
    password: '',
  });
  const { errors } = formState;

  return (
    <AuthCard
      title={t('auth.signIn.title')}
      footer={
        <>
          {t('auth.signIn.noAccount')}
          <Link to="/register" search={{ returnTo: search.returnTo }}>
            {t('auth.signIn.register')}
          </Link>
        </>
      }
    >
      {search.error && !login.error && <Alert>{providerError(search.error)}</Alert>}
      <FormError error={login.error} />
      {login.error?.code === 'email_not_verified' && (
        <Button asChild variant="secondary">
          <Link to="/check-inbox" state={{ email: getValues('email') }}>
            {t('auth.signIn.resend')}
          </Link>
        </Button>
      )}
      <form noValidate className="grid gap-4" onSubmit={handleSubmit((body) => login.mutate({ body }))}>
        <Field label={t('field.email')} error={errors.email?.message}>
          <Input type="email" autoComplete="username" {...register('email')} />
        </Field>
        <Field label={t('field.password')} error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        <Button type="submit" pending={login.isPending || status === 'signed-in'}>
          {t('auth.signIn.submit')}
        </Button>
        <Button asChild variant="link" className="justify-self-center">
          <Link to="/forgot-password">{t('auth.signIn.forgot')}</Link>
        </Button>
      </form>
      <ProviderButtons returnTo={search.returnTo} />
    </AuthCard>
  );
}
