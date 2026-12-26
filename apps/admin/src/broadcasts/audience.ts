import { useFormatters, useI18n } from '@app/client';
import type { Broadcast } from '@app/contracts';
import { localeNames } from '@app/i18n';

type Audience = Pick<Broadcast, 'audience' | 'channels'>;

/** Words for who gets a broadcast, how, and how far it is. */
export function useAudience() {
  const { t } = useI18n();
  const { number } = useFormatters();
  const channels = (names: Audience['channels']) => names.map((channel) => t(`channel.${channel}`)).join(', ');
  const people = (locale: Audience['audience']['locale']) =>
    locale ? t('audience.locale', { language: localeNames[locale] }) : t('audience.everyone');
  return {
    counts: ({ total, delivered, failed }: Broadcast['deliveries']) => ({
      total: number(total),
      delivered: number(delivered),
      failed: number(failed),
    }),
    people,
    channels,
    short: (broadcast: Audience) => `${people(broadcast.audience.locale)} · ${channels(broadcast.channels)}`,
  };
}
