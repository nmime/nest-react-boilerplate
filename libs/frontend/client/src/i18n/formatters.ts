import type { Locale } from '@app/i18n';

const secondsPerUnit = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60],
] as const;

export interface Formatters {
  date: (value: string | Date) => string;
  dateTime: (value: string | Date) => string;
  /** "5 minutes ago", "tomorrow". */
  relative: (value: string | Date, now?: Date) => string;
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
}

export function createFormatters(locale: Locale): Formatters {
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return {
    date: (value) => date.format(new Date(value)),
    dateTime: (value) => dateTime.format(new Date(value)),
    relative: (value, now = new Date()) => {
      const seconds = (new Date(value).getTime() - now.getTime()) / 1000;
      const [unit, size] = secondsPerUnit.find(([, length]) => Math.abs(seconds) >= length) ?? (['second', 1] as const);
      return relative.format(Math.trunc(seconds / size), unit);
    },
    number: (value, options) => new Intl.NumberFormat(locale, options).format(value),
  };
}
