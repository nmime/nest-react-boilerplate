import { FormError, useApiMutation, useApiQuery, useCodeMessage, useI18n, useSession, useZodForm } from '@app/client';
import { authApi, productName } from '@app/contracts';
import { Alert, Button, Card, CardContent, CardHeader, Field, Input } from '@app/ui';
import { getRouteApi } from '@tanstack/react-router';
import { usePageTitle } from '../shared/page';

const route = getRouteApi('/sign-in');

export function SignInPage() {
  const { t } = useI18n();
  const describeCode = useCodeMessage();
  const { refresh } = useSession();
  const { returnTo = import.meta.env.BASE_URL, error: refusal } = route.useSearch();
  const options = useApiQuery(authApi.options, {});
  // The new session makes the guard of this route run again, and that opens the wanted page.
  const login = useApiMutation(authApi.login, { silentError: true, onSuccess: () => refresh() });
  const provider = useApiMutation(authApi.startProvider, {
    silentError: true,
    onSuccess: ({ authorizationUrl }) => window.location.assign(authorizationUrl),
  });
  const { register, handleSubmit, formState } = useZodForm(authApi.login.schemas.body, { email: '', password: '' });
  const error = login.error ?? provider.error;

  usePageTitle(t('signIn.title'));

  return (
    <main className="mx-auto grid min-h-(--app-height) max-w-sm content-center px-4 py-8">
      <Card>
        <CardHeader as="h1" title={t('signIn.title')} description={t('signIn.text', { product: productName })} />
        <CardContent className="grid gap-4">
          {refusal && !error && <Alert>{describeCode(refusal)}</Alert>}
          <FormError error={error} />
          <form noValidate className="grid gap-4" onSubmit={handleSubmit((body) => login.mutate({ body }))}>
            <Field label={t('signIn.email')} error={formState.errors.email?.message}>
              <Input type="email" autoComplete="username" {...register('email')} />
            </Field>
            <Field label={t('signIn.password')} error={formState.errors.password?.message}>
              <Input type="password" autoComplete="current-password" {...register('password')} />
            </Field>
            <Button type="submit" pending={login.isPending}>
              {t('signIn.submit')}
            </Button>
          </form>
          {options.data?.providers.map((name) => (
            <Button
              key={name}
              variant="secondary"
              pending={provider.isPending && provider.variables.params.provider === name}
              onClick={() => provider.mutate({ params: { provider: name }, body: { returnTo } })}
            >
              {t(`signIn.provider.${name}`)}
            </Button>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
