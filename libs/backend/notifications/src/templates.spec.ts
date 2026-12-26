import { catalogProblems, locales } from '@app/i18n';
import { describe, expect, it } from 'vitest';
import en from './i18n/en.json';
import ru from './i18n/ru.json';
import { type EmailTemplates, renderEmail, renderTelegram } from './templates';

const url = 'https://app.example.com/reset?token=abc&next=%2F';
const hostile = `<img src=x onerror="alert('1')"> & {product}`;
const escaped = '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt; &amp; {product}';

const samples: EmailTemplates = {
  'verify-email': { displayName: hostile, url },
  'reset-password': { displayName: hostile, url },
  'password-changed': { displayName: hostile },
  'account-exists': { displayName: hostile, url },
  broadcast: { title: hostile, body: `First line\nsecond line\n\n${hostile}` },
};
const cases = locales.flatMap((locale) =>
  (Object.keys(samples) as (keyof EmailTemplates)[]).map((template) => ({ locale, template })),
);

describe('e-mail templates', () => {
  it('have the same messages in every language', () => {
    expect(catalogProblems(en, ru)).toEqual([]);
  });

  it.each(cases)('$template in $locale: complete, escaped and with a plain text', ({ locale, template }) => {
    const { subject, text, html } = renderEmail(template, samples[template], locale);
    expect(subject).not.toMatch(/^[a-z-]+\.subject$/);
    expect(text).toContain(hostile);
    expect(html).toContain(`<html lang="${locale}">`);
    expect(html).toContain(escaped);
    expect(html).not.toContain('<img');
    if ('url' in samples[template]) {
      expect(text).toContain(`\n${url}\n`);
      expect(html).toContain('href="https://app.example.com/reset?token=abc&amp;next=%2F"');
    }
  });

  it('speaks the language of the account', () => {
    expect(renderEmail('password-changed', samples['password-changed'], 'ru').subject).toBe('Ваш пароль изменён');
  });

  it('keeps the paragraphs and line breaks of a broadcast', () => {
    const { html, text } = renderEmail('broadcast', samples.broadcast, 'en');
    expect(html).toContain('>First line<br>second line</p>');
    expect(text).toContain('First line\nsecond line\n\n');
  });

  it('refuses links that are not web addresses, without quoting them', () => {
    const render = () => renderEmail('verify-email', { displayName: 'Ann', url: 'javascript:secret' }, 'en');
    expect(render).toThrow(/url/);
    expect(render).not.toThrow(/secret/);
  });
});

it('escapes Telegram messages', () => {
  const { text } = renderTelegram('broadcast', { title: 'A < B', body: 'x\n<b>y</b> & z' });
  expect(text).toBe('<b>A &lt; B</b>\n\nx\n&lt;b&gt;y&lt;/b&gt; &amp; z');
});
