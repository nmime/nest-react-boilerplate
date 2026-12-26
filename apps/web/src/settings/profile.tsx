import { FormError, submitTo, useApiMutation, useI18n, useZodForm } from '@app/client';
import { meApi } from '@app/contracts';
import { localeNames, locales } from '@app/i18n';
import { Button, Card, CardContent, CardFooter, Field, Input, Select, toast } from '@app/ui';
import { Controller } from 'react-hook-form';
import { useCurrentUser } from '../shell/current-user';

const languages = locales.map((value) => ({ value, label: localeNames[value] }));

export function ProfileSettings() {
  const { t } = useI18n();
  const { displayName, email, locale } = useCurrentUser();
  const save = useApiMutation(meApi.update, {
    invalidates: [meApi.get],
    silentError: true,
    onSuccess: () => void toast.success(t('settings.saved')),
  });
  // Follows the account, for example when the language was changed in the menu.
  const form = useZodForm(meApi.update.schemas.body, { displayName, locale });
  const { control, register, formState } = form;
  return (
    <form noValidate onSubmit={submitTo(form, (body) => save.mutateAsync({ body }))}>
      <Card>
        <CardContent className="grid gap-4 sm:max-w-md">
          <FormError error={save.error} />
          {email && (
            <Field label={t('field.email')}>
              <Input value={email} readOnly />
            </Field>
          )}
          <Field label={t('field.name')} error={formState.errors.displayName?.message}>
            <Input autoComplete="name" {...register('displayName')} />
          </Field>
          <Field label={t('language.label')} hint={t('settings.profile.languageHint')}>
            <Controller
              control={control}
              name="locale"
              render={({ field: { value, onChange, onBlur } }) => (
                <Select options={languages} value={value} onValueChange={onChange} onBlur={onBlur} />
              )}
            />
          </Field>
        </CardContent>
        <CardFooter>
          <Button type="submit" pending={save.isPending} aria-disabled={!formState.isDirty}>
            {t('common.save')}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
