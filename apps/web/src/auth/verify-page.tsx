import { FormError, useApiMutation, useI18n, useSession, useZodForm } from '@app/client';
import { authApi } from '@app/contracts';
import { Alert, Button, Field, Input } from '@app/ui';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { AuthCard } from './auth-layout';

const route = getRouteApi('/linked/verify-email');

/** The password proves that the address belongs to whoever registered it, not only to whoever opened the link. */
export function VerifyPage() {
  const { t } = useI18n();
  const { token } = route.useSearch();
  const navigate = useNavigate();
  const { refresh } = useSession();
  const verify = useApiMutation(authApi.verifyEmail, {
    silentError: true,
    onSuccess: async () => {
      if (!(await refresh())) throw new Error('The browser did not keep the session cookie');
      await navigate({ to: '/', replace: true });
    },
  });
  const { register, handleSubmit, formState } = useZodForm(authApi.verifyEmail.schemas.body.pick({ password: true }), {
    password: '',
  });
  const wrong = verify.error?.code === 'invalid_credentials';

  return (
    <AuthCard
      title={t('auth.verify.title')}
      description={token && t('auth.verify.description')}
      footer={<Link to="/check-inbox">{t('auth.signIn.resend')}</Link>}
    >
      {!wrong && <FormError error={verify.error} />}
      {token ? (
        <form
          noValidate
          className="grid gap-4"
          onSubmit={handleSubmit(({ password }) => verify.mutate({ body: { token, password } }))}
        >
          <Field
            label={t('field.password')}
            error={formState.errors.password?.message ?? (wrong && t('auth.verify.wrongPassword'))}
          >
            <Input type="password" autoComplete="current-password" {...register('password')} />
          </Field>
          <Button type="submit" pending={verify.isPending}>
            {t('auth.verify.submit')}
          </Button>
          <Button asChild variant="link" className="justify-self-center">
            <Link to="/forgot-password">{t('auth.signIn.forgot')}</Link>
          </Button>
        </form>
      ) : (
        <Alert>{t('auth.badLink')}</Alert>
      )}
    </AuthCard>
  );
}
