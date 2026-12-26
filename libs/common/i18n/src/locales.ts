export const locales = ['en', 'ru'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'en';

/** Each language in its own words, for language pickers. */
export const localeNames: Record<Locale, string> = { en: 'English', ru: 'Русский' };

export function isLocale(value: unknown): value is Locale {
  return locales.some((locale) => locale === value);
}

/**
 * Picks the best supported locale from an Accept-Language header, a language tag such as `ru-RU`,
 * or a list of tags such as `navigator.languages`.
 */
export function matchLocale(preferred: string | readonly string[] | null | undefined): Locale {
  const header = typeof preferred === 'string' ? preferred : (preferred ?? []).join(',');
  const wanted = header
    .split(',')
    .map((part) => {
      const [tag = '', ...parameters] = part.trim().toLowerCase().split(';');
      const quality = parameters.map((parameter) => /^\s*q=([\d.]+)\s*$/.exec(parameter)?.[1]).find(Boolean);
      return { language: tag.split(/[-_]/)[0], quality: quality === undefined ? 1 : Number(quality) };
    })
    .filter(({ quality }) => quality > 0)
    .sort((left, right) => right.quality - left.quality);
  return wanted.map(({ language }) => language).find(isLocale) ?? defaultLocale;
}
