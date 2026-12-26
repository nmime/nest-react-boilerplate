import { useApiMutation, useI18n } from '@app/client';
import { authApi } from '@app/contracts';
import { Button, Field, Input } from '@app/ui';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { FormError, useZodForm } from '../shared/forms';
import { AuthCard } from './auth-layout';
import { ProviderButtons } from './providers';

const route = getRouteApi('/guest/register');

export function RegisterPage() {
  const { t, locale } = useI18n();
  const { returnTo } = route.useSearch();
  const navigate = useNavigate();
  const create = useApiMutation(authApi.register, {
    silentError: true,
    onSuccess: (_, { body }) => navigate({ to: '/check-inbox', state: { email: body.email } }),
  });
  const { register, handleSubmit, formState } = useZodForm(authApi.register.schemas.body, {
    defaultValues: { displayName: '', email: '', password: '' },
  });
  const { errors } = formState;

  return (
    <AuthCard
      title={t('auth.register.title')}
      footer={
        <>
          {t('auth.register.haveAccount')}
          <Link to="/sign-in" search={{ returnTo }}>
            {t('auth.signIn.submit')}
          </Link>
        </>
      }
    >
      <FormError error={create.error} />
      <form
        noValidate
        className="grid gap-4"
        onSubmit={handleSubmit((body) => create.mutate({ body: { ...body, locale } }))}
      >
        <Field label={t('field.name')} error={errors.displayName?.message}>
          <Input autoComplete="name" {...register('displayName')} />
        </Field>
        <Field label={t('field.email')} error={errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field
          label={t('field.password')}
          hint={!errors.password && t('field.passwordHint')}
          error={errors.password?.message}
        >
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Button type="submit" pending={create.isPending}>
          {t('auth.register.submit')}
        </Button>
      </form>
      <ProviderButtons returnTo={returnTo} />
    </AuthCard>
  );
}
