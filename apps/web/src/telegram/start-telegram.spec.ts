import { bootTheme } from '@app/client/boot-theme';
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { emitEvent, mockTelegramEnv } from '@tma.js/sdk';
import { expect, it, vi } from 'vitest';
import { bootTelegramTheme } from '../boot';
import type { Launch } from './launch';
import { startTelegram } from './telegram';

const launchParams = new URLSearchParams({
  tgWebAppData: new URLSearchParams({ auth_date: '1700000000', hash: 'h', signature: 's' }).toString(),
  tgWebAppPlatform: 'ios',
  tgWebAppVersion: '9.0',
  tgWebAppThemeParams: JSON.stringify({ bg_color: '#17212b' }),
}).toString();
const launch: Launch = { raw: launchParams, initData: '', language: null, fresh: true };

it('reports ready, paints the frame, binds the insets of tokens.css and drives the back button', async () => {
  const sent: { name: string; params?: unknown }[] = [];
  const insets = { top: 11, bottom: 22, left: 0, right: 0 };
  mockTelegramEnv({
    launchParams,
    onEvent({ name, params }) {
      sent.push({ name, params });
      if (name === 'web_app_request_viewport') {
        emitEvent('viewport_changed', { width: 375, height: 600, is_expanded: true, is_state_stable: true });
      }
      if (name === 'web_app_request_safe_area') emitEvent('safe_area_changed', insets);
      if (name === 'web_app_request_content_safe_area') emitEvent('content_safe_area_changed', { ...insets, top: 33 });
    },
  });
  const root = document.documentElement;
  root.style.setProperty('--card', '#151d21');
  location.hash = launchParams;
  bootTheme();
  bootTelegramTheme();

  const telegram = startTelegram(launch);
  expect(root.dataset['theme']).toBe('dark');
  expect(sent).toContainEqual({ name: 'web_app_ready', params: undefined });
  expect(sent).toContainEqual({ name: 'web_app_expand', params: undefined });
  expect(sent).toContainEqual({ name: 'web_app_set_header_color', params: { color: '#151d21' } });
  await vi.waitFor(() => expect(root.style.getPropertyValue('--tg-viewport-stable-height')).toBe('600px'));
  expect(root.style.getPropertyValue('--tg-viewport-safe-area-inset-bottom')).toBe('22px');
  expect(root.style.getPropertyValue('--tg-viewport-content-safe-area-inset-top')).toBe('33px');

  emitEvent('theme_changed', { theme_params: { bg_color: '#ffffff' } });
  expect(root.dataset['theme']).toBe('light');

  telegram.confirmClosing(true);
  expect(sent.at(-1)).toEqual({ name: 'web_app_setup_closing_behavior', params: { need_confirmation: true } });

  vi.stubGlobal('scrollTo', vi.fn());
  const page = createRootRoute();
  const router = createRouter({
    routeTree: page.addChildren(
      ['/notes', '/notes/new'].map((path) => createRoute({ getParentRoute: () => page, path })),
    ),
    history: createMemoryHistory({ initialEntries: ['/notes', '/notes/new'], initialIndex: 1 }),
  });
  telegram.connectBackButton(router);
  router.emit({
    type: 'onResolved',
    fromLocation: undefined,
    toLocation: router.latestLocation,
    pathChanged: true,
    hrefChanged: true,
    hashChanged: false,
  });
  expect(sent.at(-1)).toEqual({ name: 'web_app_setup_back_button', params: { is_visible: true } });
  emitEvent('back_button_pressed');
  expect(router.history.location.pathname).toBe('/notes');
});
