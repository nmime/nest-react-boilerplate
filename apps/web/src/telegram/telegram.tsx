import { backButton, closingBehavior, init, miniApp, themeParams, viewport } from '@tma.js/sdk';
import type { AnyRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { navigation } from '../navigation';
import { Gate } from './gate';
import type { Launch } from './launch';

/** What the app may ask of Telegram. */
export interface Telegram {
  Gate: (props: { children: ReactNode }) => ReactNode;
  /** Shows Telegram's back button on every page below the main navigation. */
  connectBackButton: (router: AnyRouter) => void;
  /** While true, Telegram asks before it closes the app. */
  confirmClosing: (confirm: boolean) => void;
}

/** Telegram clients differ in what they support, and nothing here is worth an app that does not start. */
function attempt(action: () => void) {
  try {
    action();
  } catch {
    // This client does without.
  }
}

/** Paints Telegram's own bars in the colours of the page next to them. */
function paintFrame() {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  attempt(() => miniApp.setBgColor(color('--background')));
  attempt(() => miniApp.setHeaderColor(color('--card')));
  attempt(() => miniApp.setBottomBarColor(color('--card')));
}

function followTheme() {
  const report = (color: string | undefined) => {
    if (color) window.dispatchEvent(new CustomEvent('telegramtheme', { detail: color }));
  };
  themeParams.mount();
  report(themeParams.bgColor());
  themeParams.bgColor.sub(report);
}

/** Binds the size and the insets that tokens.css reads as `--tg-viewport-*`. */
async function followViewport() {
  try {
    attempt(() => viewport.expand());
    await viewport.mount({ timeout: 3000 });
    viewport.bindCssVars();
  } catch {
    // The page then uses the size and the insets the browser reports.
  }
}

/** Not full screen on purpose: this is a tool, and Telegram's header with its close button belongs above it. */
export function startTelegram(launch: Launch): Telegram {
  attempt(() => init());
  attempt(followTheme);
  attempt(() => miniApp.mount());
  attempt(() => backButton.mount());
  attempt(() => closingBehavior.mount());
  paintFrame();
  new MutationObserver(paintFrame).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  void followViewport();
  attempt(() => miniApp.ready());

  return {
    Gate: ({ children }) => (
      <Gate launch={launch} onClose={() => attempt(() => miniApp.close())}>
        {children}
      </Gate>
    ),
    connectBackButton(router) {
      router.subscribe('onResolved', ({ toLocation }) => {
        const topLevel = navigation.some(({ to }) => to === toLocation.pathname);
        attempt(() => (topLevel ? backButton.hide() : backButton.show()));
      });
      attempt(() => {
        backButton.onClick(() => {
          if (router.history.canGoBack()) router.history.back();
          else void router.navigate({ to: '/' });
        });
      });
    },
    confirmClosing(confirm) {
      attempt(() => (confirm ? closingBehavior.enableConfirmation() : closingBehavior.disableConfirmation()));
    },
  };
}
