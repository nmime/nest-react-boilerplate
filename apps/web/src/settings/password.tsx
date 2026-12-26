import { useApiMutation, useI18n } from '@app/client';
import { meApi } from '@app/contracts';
import { Button, Card, CardContent, CardFooter, CardHeader, Field, Input, toast } from '@app/ui';
import { FormError, useZodForm } from '../shared/forms';
import { useCurrentUser } from '../shell/current-user';

export function PasswordSettings() {
  const { t } = useI18n();
  const { email, hasPassword } = useCurrentUser();
  const { register, handleSubmit, reset, formState } = useZodForm(meApi.changePassword.schemas.body, {
    defaultValues: { newPassword: '' },
  });
  const change = useApiMutation(meApi.changePassword, {
    invalidates: [meApi.get, meApi.sessions],
    silentError: true,
    onSuccess: () => {
      reset();
      toast.success(t('settings.password.changed'));
    },
  });
  const { errors } = formState;
  const wrong = change.error?.code === 'invalid_credentials';

  if (!email) return <p className="text-muted-foreground">{t('settings.password.needsEmail')}</p>;
  return (
    <form noValidate onSubmit={handleSubmit((body) => change.mutate({ body }))}>
      <Card>
        <CardHeader
          title={hasPassword ? t('settings.password.change') : t('settings.password.set')}
          description={t('settings.password.description')}
        />
        <CardContent className="grid gap-4 sm:max-w-md">
          {!wrong && <FormError error={change.error} />}
          {hasPassword && (
            <Field
              label={t('field.currentPassword')}
              error={errors.currentPassword?.message ?? (wrong && t('settings.password.wrong'))}
            >
              {/* An empty value is refused by the schema; without this field nothing is sent. */}
              <Input type="password" autoComplete="current-password" {...register('currentPassword')} defaultValue="" />
            </Field>
          )}
          <Field
            label={t('field.newPassword')}
            hint={!errors.newPassword && t('field.passwordHint')}
            error={errors.newPassword?.message}
          >
            <Input type="password" autoComplete="new-password" {...register('newPassword')} />
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="submit" pending={change.isPending}>
            {t('common.save')}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
