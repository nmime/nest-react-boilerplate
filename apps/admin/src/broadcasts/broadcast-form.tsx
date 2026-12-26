import { FormError, submitTo, useI18n, useUnsavedChanges, useZodForm } from '@app/client';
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
import type { ReactNode } from 'react';
import { Controller, useWatch } from 'react-hook-form';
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
  /** Rejects when the draft could not be saved; the reason then comes back as `error`. */
  onSave: (content: Content) => Promise<unknown>;
  pending: boolean;
  error: Error | null;
  /** Further buttons. They can only act on what is saved, so they learn whether anything is not. */
  actions?: (unsaved: boolean) => ReactNode;
}

const everyone = '*';

export function BroadcastForm({ content, onSave, pending, error, actions }: BroadcastFormProps) {
  const { t } = useI18n();
  const form = useZodForm(broadcastContentSchema, content);
  const { register, control, formState } = form;
  const [title, body] = useWatch({ control, name: ['title', 'body'] });
  const { errors, isDirty } = formState;
  useUnsavedChanges(isDirty);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <form noValidate onSubmit={submitTo(form, onSave)}>
          <CardContent className="grid gap-4">
            <FormError error={error} />
            <Field label={t('broadcast.title')} error={errors.title?.message} required>
              <Input {...register('title')} />
            </Field>
            <Field
              label={t('broadcast.body')}
              hint={t('broadcast.bodyHint', { count: body.trim().length })}
              error={errors.body?.message}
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
          </CardContent>
          <CardFooter>
            <Button type="submit" variant={actions ? 'secondary' : 'primary'} pending={pending}>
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
