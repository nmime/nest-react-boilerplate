import { bootTheme } from '@app/client/boot-theme';
import { beforeEach, expect, it, vi } from 'vitest';
import { bootTelegramTheme, watchBoot } from './boot';

const root = document.documentElement;
const dark = '#17212b';
const launch = (background: string) =>
  new URLSearchParams({
    tgWebAppPlatform: 'ios',
    tgWebAppThemeParams: JSON.stringify({ text_color: '#ffffff', bg_color: background }),
  }).toString();

beforeEach(() => {
  delete root.dataset['themePreference'];
  delete root.dataset['theme'];
  localStorage.clear();
  sessionStorage.clear();
  location.hash = '';
});

it('follows the theme of Telegram until somebody picks one', () => {
  location.hash = launch(dark);
  bootTheme();
  bootTelegramTheme();
  expect(root.dataset['theme']).toBe('dark');
  window.dispatchEvent(new CustomEvent('telegramtheme', { detail: '#ffffff' }));
  expect(root.dataset['theme']).toBe('light');
  window.dispatchEvent(new CustomEvent('themepreference', { detail: 'dark' }));
  window.dispatchEvent(new CustomEvent('telegramtheme', { detail: '#ffffff' }));
  expect(root.dataset['theme']).toBe('dark');
});

it('replaces the spinner with a message in one language when the app does not start', () => {
  vi.useFakeTimers();
  localStorage.setItem('locale', 'ru');
  document.body.innerHTML = `<div data-boot><i data-boot-wait></i><div data-boot-failed hidden>
    <p lang="en">Not loaded</p><p lang="ru">Не загрузилось</p><button></button></div></div>`;
  watchBoot();
  const message = document.querySelector('[data-boot-failed]');
  expect(message).not.toBeVisible();
  document.head.append(document.createElement('script'));
  document.querySelector('script')?.dispatchEvent(new Event('error'));
  expect(document.querySelector('[data-boot-wait]')).not.toBeVisible();
  expect(document.querySelector('[lang=ru]')).toBeVisible();
  expect(document.querySelector('[lang=en]')).not.toBeVisible();
  vi.useRealTimers();
});
