import { createTranslator, isLocale, type Locale, matchLocale, type Translator } from '@app/i18n';
import { importWithRetry } from '../import-with-retry';
import { readStored, store } from '../storage';

type CatalogLoader<Key extends string> = () => Promise<{ default: Readonly<Record<Key, string>> }>;
export type Catalogs<Key extends string = string> = Readonly<Record<Locale, CatalogLoader<Key>>>;

/** Texts that this library shows itself. `defineCatalogs` demands them from every app. */
export type LibraryKey =
  | `errors.${'unknown' | 'network' | 'timeout' | 'invalid_response' | 'internal' | 'unavailable' | 'rate_limited'}`
  | 'errors.sign_in_failed'
  | `validation.${'required' | 'email' | 'tooShort' | 'tooLong' | 'invalid'}`
  | `unsaved.${'title' | 'description' | 'leave' | 'stay'}`;

/** Registers one lazy catalog per locale. English is the source: its keys are the keys of `t`. */
export function defineCatalogs<Source extends Readonly<Record<string, string>> & Record<LibraryKey, string>>(
  loaders: { en: () => Promise<{ default: Source }> } & Record<
    Exclude<Locale, 'en'>,
    CatalogLoader<NoInfer<keyof Source & string>>
  >,
): Catalogs<keyof Source & string> {
  return loaders;
}

/** The language of one running app: an object the app creates, not a module variable. */
export interface I18n {
  readonly locale: Locale;
  readonly translator: Translator;
  setLocale: (locale: Locale) => Promise<void>;
  subscribe: (listener: () => void) => () => void;
}

interface I18nOptions {
  /** Language tag of the host app, for example the one Telegram passes at launch. */
  launchLocale?: string | null;
}

const storageKey = 'locale';

function bootLocale(launchLocale?: string | null): Locale {
  const saved = readStored(storageKey);
  return isLocale(saved) ? saved : matchLocale([...(launchLocale ? [launchLocale] : []), ...navigator.languages]);
}

/** Loads the catalog of the first locale; render after it resolves and only that one is downloaded. */
export async function createI18n(catalogs: Catalogs, { launchLocale }: I18nOptions = {}): Promise<I18n> {
  const load = async (locale: Locale) => {
    const catalog = await importWithRetry(catalogs[locale]);
    return createTranslator(locale, catalog.default);
  };
  const listeners = new Set<() => void>();
  let latestRequest = 0;
  let translator = await load(bootLocale(launchLocale));
  document.documentElement.lang = translator.locale;

  return {
    get locale() {
      return translator.locale;
    },
    get translator() {
      return translator;
    },
    async setLocale(locale) {
      const request = ++latestRequest;
      const next = await load(locale);
      // Somebody picked another language while this one was loading.
      if (request !== latestRequest) return;
      translator = next;
      store(storageKey, locale);
      document.documentElement.lang = locale;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
