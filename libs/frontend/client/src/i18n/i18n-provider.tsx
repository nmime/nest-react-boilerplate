import type { Locale, Translator } from '@app/i18n';
import { createContext, type ReactNode, useContext, useMemo, useSyncExternalStore } from 'react';
import { createFormatters, type Formatters } from './formatters';
import type { Catalogs, I18n } from './i18n';

/**
 * Tells `t` which keys exist. Every app declares its own once:
 * `declare module '@app/client' { interface Register { catalogs: typeof catalogs } }`
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled in by the apps
export interface Register {}
export type MessageKey = Register extends { catalogs: Catalogs<infer Key> } ? Key : string;

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ i18n, children }: { i18n: I18n; children: ReactNode }) {
  return <I18nContext value={i18n}>{children}</I18nContext>;
}

export function useI18n(): {
  t: Translator<MessageKey>;
  /** `t` for keys that are only known at run time. */
  translator: Translator;
  locale: Locale;
  setLocale: (locale: Locale) => Promise<void>;
} {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error('useI18n needs an I18nProvider');
  const translator = useSyncExternalStore(i18n.subscribe, () => i18n.translator);
  return { t: translator, translator, locale: translator.locale, setLocale: i18n.setLocale };
}

export function useFormatters(): Formatters {
  const { locale } = useI18n();
  return useMemo(() => createFormatters(locale), [locale]);
}
