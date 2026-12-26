import { bootTheme } from '@app/client/boot';
import { beforeEach, expect, it } from 'vitest';
import { bootTelegramTheme } from './boot-theme';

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
