import type { Translator } from '@app/i18n';
import { ApiError } from './api/api-error';
import { useI18n } from './i18n/i18n-provider';

/** The app's text for `errors.<code>`, else what the API said, else the app's text for `errors.unknown`. */
export function errorMessage(t: Translator, error: unknown): string {
  if (error instanceof ApiError) {
    const key = `errors.${error.code}`;
    const text = t(key);
    if (text !== key) return text;
    if (error.problem?.detail) return error.problem.detail;
  }
  return t('errors.unknown');
}

export function useErrorMessage(): (error: unknown) => string {
  const { translator } = useI18n();
  return (error) => errorMessage(translator, error);
}
