import type { Translator } from '@app/i18n';
import { ApiError } from './api/api-error';
import { useI18n } from './i18n/i18n-provider';

/** The app's text for `errors.<code>`, or for another key when it has none. */
function codeMessage(t: Translator, code: string, fallback: string): string {
  const key = `errors.${code}`;
  const text = t(key);
  return text === key ? t(fallback) : text;
}

/** What the API says, already in the language of the app. The app has texts only for failures without an answer. */
export function errorMessage(t: Translator, error: unknown): string {
  if (!(error instanceof ApiError)) return t('errors.unknown');
  const { code, problem } = error;
  // The detail alone can be short of its subject, for example "Check both and try again".
  if (problem?.detail) return `${problem.title}. ${problem.detail}`;
  return codeMessage(t, code, 'errors.unknown');
}

/** The API sends the browser back with `?error=<problem code>` when a provider sign-in or connection failed. */
export function useCodeMessage(): (code: string) => string {
  const { translator } = useI18n();
  return (code) => codeMessage(translator, code, 'errors.sign_in_failed');
}

export function useErrorMessage(): (error: unknown) => string {
  const { translator } = useI18n();
  return (error) => errorMessage(translator, error);
}
