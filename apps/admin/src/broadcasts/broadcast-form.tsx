import { useErrorMessage, useI18n } from '@app/client';
import { type Broadcast, broadcastChannels, broadcastContentSchema } from '@app/contracts';
import { localeNames, locales } from '@app/i18n';
import {
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  Checkbox,
  Field,
  FieldGroup,
  Input,
  Select,
  Textarea,
} from '@app/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

type Content = z.input<typeof broadcastContentSchema>;

export const emptyContent: Content = { title: '', body: '', channels: ['email'], audience: { locale: null } };
export const contentOf = ({ title, body, channels, audience }: Broadcast): Content => ({
  title,
  body,
  channels,
  audience,
});

interface BroadcastFormProps {
  content: Content;
  /** Saves and returns the draft; a failure is shown inside the form. */
  onSave: (content: Content) => Promise<Broadcast>;
  /** Further buttons. They can only act on what is saved, so they learn whether anything is not. */
  actions?: (unsaved: boolean) => ReactNode;
}

const everyone = '*';

export function BroadcastForm({ content, onSave, actions }: BroadcastFormProps) {
  const { t } = useI18n();
  const describe = useErrorMessage();
  const { register, control, handleSubmit, reset, setError, formState } = useForm({
    resolver: zodResolver(broadcastContentSchema),
    defaultValues: content,
  });
  const [title, body] = useWatch({ control, name: ['title', 'body'] });
  const { errors, isDirty, isSubmitting } = formState;
  const save = handleSubmit(async (valid) => {
    try {
      reset(contentOf(await onSave(valid)));
    } catch (error) {
      setError('root', { message: describe(error) });
    }
  });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <form noValidate onSubmit={save}>
          <CardContent className="grid gap-4">
            <Field label={t('broadcast.title')} error={errors.title && t('broadcast.titleError')} required>
              <Input {...register('title')} />
            </Field>
            <Field
              label={t('broadcast.body')}
              hint={t('broadcast.bodyHint', { count: body.trim().length })}
              error={errors.body && t('broadcast.bodyError')}
              required
            >
              <Textarea rows={10} {...register('body')} />
            </Field>
            <Controller
              control={control}
              name="channels"
              render={({ field }) => (
                <FieldGroup
                  label={t('broadcast.channels')}
                  error={errors.channels && t('broadcast.channelsError')}
                  required
                >
                  {broadcastChannels.map((channel) => (
                    <Field key={channel} layout="inline" label={t(`channel.${channel}`)}>
                      <Checkbox
                        checked={field.value.includes(channel)}
                        onCheckedChange={(checked) =>
                          field.onChange(
                            broadcastChannels.filter((c) => (c === channel ? checked : field.value.includes(c))),
                          )
                        }
                      />
                    </Field>
                  ))}
                </FieldGroup>
              )}
            />
            <Controller
              control={control}
              name="audience.locale"
              render={({ field }) => (
                <Field label={t('broadcast.audience')} className="max-w-72">
                  <Select
                    value={field.value ?? everyone}
                    options={[
                      { value: everyone, label: t('audience.everyone') },
                      ...locales.map((value) => ({
                        value,
                        label: t('audience.locale', { language: localeNames[value] }),
                      })),
                    ]}
                    onValueChange={(value) => field.onChange(value === everyone ? null : value)}
                  />
                </Field>
              )}
            />
            {errors.root && (
              <p role="alert" className="text-destructive">
                {errors.root.message}
              </p>
            )}
          </CardContent>
          <CardFooter>
            <Button type="submit" variant={actions ? 'secondary' : 'primary'} pending={isSubmitting}>
              {t('broadcast.save')}
            </Button>
            {actions?.(isDirty)}
          </CardFooter>
        </form>
      </Card>
      <MessagePreview title={title} body={body} />
    </div>
  );
}

export function MessagePreview({ title, body }: { title: string; body: string }) {
  const { t } = useI18n();
  return (
    <Card aria-label={t('broadcast.message')}>
      <CardHeader title={t('broadcast.message')} />
      <CardContent className="grid gap-2">
        <p className="font-semibold">{title || t('broadcast.titlePlaceholder')}</p>
        <p className="whitespace-pre-wrap">{body || t('broadcast.bodyPlaceholder')}</p>
      </CardContent>
    </Card>
  );
}
