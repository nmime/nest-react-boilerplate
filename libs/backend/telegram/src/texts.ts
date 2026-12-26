import { createTranslator, type Locale, type Translator } from '@app/i18n';
import en from './i18n/en.json';
import ru from './i18n/ru.json';

export type TextKey = keyof typeof en;

export const texts: Record<Locale, Translator<TextKey>> = {
  en: createTranslator<TextKey>('en', en),
  ru: createTranslator<TextKey>('ru', ru),
};
