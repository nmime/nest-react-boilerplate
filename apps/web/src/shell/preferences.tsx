import { type ThemePreference, useApiMutation, useErrorMessage, useI18n, useSession, useTheme } from '@app/client';
import { meApi } from '@app/contracts';
import { isLocale, type Locale, localeNames, locales } from '@app/i18n';
import { DropdownMenuRadioGroup, DropdownMenuRadioItem, toast } from '@app/ui';

export const themePreferences = ['system', 'light', 'dark'] as const satisfies readonly ThemePreference[];

export function ThemeItems() {
  const { t } = useI18n();
  const { preference, setPreference } = useTheme();
  return (
    <DropdownMenuRadioGroup value={preference}>
      {themePreferences.map((theme) => (
        <DropdownMenuRadioItem key={theme} value={theme} onSelect={() => setPreference(theme)}>
          {t(`theme.${theme}`)}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

export function LanguageItems({ onChange }: { onChange: (locale: Locale) => void }) {
  const { locale } = useI18n();
  return (
    <DropdownMenuRadioGroup value={locale} onValueChange={(value) => isLocale(value) && onChange(value)}>
      {locales.map((value) => (
        <DropdownMenuRadioItem key={value} value={value} lang={value}>
          {localeNames[value]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** A guest changes the language of the page. An account has one language for the app and its e-mails; SessionSync applies it. */
export function useChangeLocale() {
  const { setLocale } = useI18n();
  const { user } = useSession();
  const describe = useErrorMessage();
  const save = useApiMutation(meApi.update, { invalidates: [meApi.get] });
  return {
    pending: save.isPending,
    change: (locale: Locale) => {
      if (user) save.mutate({ body: { locale } });
      else setLocale(locale).catch((error: unknown) => toast.error(describe(error)));
    },
  };
}
