import { productName } from '@app/contracts';
import { createTranslator, type Locale, type Translator } from '@app/i18n';
import { z } from 'zod';
import en from './i18n/en.json';
import ru from './i18n/ru.json';

const person = z.object({ displayName: z.string() });
const link = person.extend({ url: z.url({ protocol: /^https?$/ }) });
const announcement = z.object({ title: z.string(), body: z.string() });

/** What each template needs. A `url` may be a one-time link: it is erased from the job once the job ends. */
export const emailTemplates = {
  'verify-email': link,
  'reset-password': link,
  'password-changed': person,
  'account-exists': link,
  broadcast: announcement,
};
export const telegramTemplates = { broadcast: announcement };

type DataOf<Templates extends Record<string, z.ZodType>> = { [Name in keyof Templates]: z.output<Templates[Name]> };
export type EmailTemplates = DataOf<typeof emailTemplates>;
export type EmailTemplate = keyof EmailTemplates;
export type TelegramTemplates = DataOf<typeof telegramTemplates>;
export type TelegramTemplate = keyof TelegramTemplates;

type Key = keyof typeof en;
const russian: Record<Key, string> = ru;
const translators: Record<Locale, Translator<Key>> = {
  en: createTranslator('en', en),
  ru: createTranslator('ru', russian),
};

interface Action {
  label: string;
  url: string;
}

/** Throws a ZodError when the data does not fit the template; such an error never quotes a value. */
export function renderEmail(template: EmailTemplate, data: unknown, locale: Locale) {
  if (template === 'broadcast') {
    const { title, body } = announcement.parse(data);
    return letter(locale, title, body.split(/\n{2,}/));
  }
  if (template === 'password-changed') return accountLetter(template, person.parse(data), locale);
  const { displayName, url } = link.parse(data);
  const action = { label: translators[locale](`${template}.action`), url };
  return accountLetter(template, { displayName }, locale, action);
}

/** The body of a `sendMessage` call without the chat. */
export function renderTelegram(_template: TelegramTemplate, data: unknown) {
  const { title, body } = announcement.parse(data);
  return { text: `<b>${escapeHtml(title)}</b>\n\n${escapeHtml(body)}`, parse_mode: 'HTML' };
}

function accountLetter(
  template: Exclude<EmailTemplate, 'broadcast'>,
  { displayName }: z.output<typeof person>,
  locale: Locale,
  action?: Action,
) {
  const t = translators[locale];
  const paragraphs = [t('greeting', { displayName }), t(`${template}.text`, { product: productName })];
  return letter(locale, t(`${template}.subject`), paragraphs, action, t(`${template}.note`));
}

/** The one place that builds HTML: everything that comes in is plain text and is escaped here. */
function letter(locale: Locale, title: string, paragraphs: readonly string[], action?: Action, note?: string) {
  const hint = translators[locale]('link_hint');
  const text = [...paragraphs, action && `${action.label}:\n${action.url}`, note, `--\n${productName}`];
  const html = `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#f4f4f5;color:#18181b;font:16px/1.5 system-ui,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:32px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h1>
${paragraphs.map((paragraph) => `<p style="margin:0 0 16px">${toHtml(paragraph)}</p>`).join('\n')}
${action ? buttonHtml(action, hint) : ''}
${note ? `<p style="${quiet}">${toHtml(note)}</p>` : ''}
</div>
<p style="${quiet};text-align:center">${escapeHtml(productName)}</p>
</body>
</html>`;
  return { subject: title, text: text.filter(Boolean).join('\n\n'), html };
}

const quiet = 'margin:16px 0 0;color:#52525b;font-size:14px';

const buttonHtml = ({ label, url }: Action, hint: string) =>
  `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 20px;background:#18181b;color:#ffffff;border-radius:6px;text-decoration:none">${escapeHtml(label)}</a></p>
<p style="${quiet}">${escapeHtml(hint)}<br><span style="word-break:break-all">${escapeHtml(url)}</span></p>`;

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => entities[character] ?? '');
const toHtml = (text: string) => escapeHtml(text).replaceAll('\n', '<br>');
