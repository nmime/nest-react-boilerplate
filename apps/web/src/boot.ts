/*
 * What index.html runs before the first paint, as one small file written by vite.config.ts. The functions are sent as
 * source text, so none of them may refer to anything outside itself.
 */

/** Shows the message of the boot shell when the app cannot start: a file is missing, the start fails or takes too long. */
export function watchBoot(): void {
  function fail() {
    const shell = document.querySelector('[data-boot]');
    // React has replaced the shell: from here on the app reports its own errors.
    if (!shell) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem('locale');
    } catch {
      // Storage is blocked: use the language of the browser.
    }
    const language = (saved ?? navigator.language).startsWith('ru') ? 'ru' : 'en';
    shell.querySelector('[data-boot-wait]')?.setAttribute('hidden', '');
    shell.querySelector('[data-boot-failed]')?.removeAttribute('hidden');
    for (const text of shell.querySelectorAll('[lang]')) {
      text.toggleAttribute('hidden', text.getAttribute('lang') !== language);
    }
    shell.querySelector('button')?.addEventListener('click', () => location.reload());
  }
  // The capture phase also sees scripts and styles that fail to load.
  window.addEventListener('error', fail, true);
  window.addEventListener('unhandledrejection', fail);
  setTimeout(fail, 15_000);
}

/**
 * In Telegram the theme "system" means the theme of Telegram, which can differ from the one of the device.
 * Runs after bootTheme, whose choice it corrects. The Mini App reports later changes with a `telegramtheme` event.
 */
export function bootTelegramTheme(): void {
  const root = document.documentElement;
  let launch = location.hash;
  try {
    // The router drops the hash; after a reload the launch is only known from here.
    if (!launch.includes('tgWebAppPlatform=')) launch = `#${sessionStorage.getItem('telegram-launch') ?? ''}`;
  } catch {
    // Storage is blocked: the hash is all there is.
  }
  const themeParams = new URLSearchParams(launch.slice(1)).get('tgWebAppThemeParams');
  if (!themeParams) return;
  let background = /"bg_color":\s*"(#[\da-f]{6})"/i.exec(themeParams)?.[1];

  function apply() {
    if (!background || root.dataset['themePreference'] !== 'system') return;
    const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => parseInt(background?.slice(at, at + 2) ?? '', 16));
    const theme = red * 0.299 + green * 0.587 + blue * 0.114 < 128 ? 'dark' : 'light';
    root.dataset['theme'] = theme;
    root.style.colorScheme = theme;
  }

  apply();
  window.addEventListener('telegramtheme', (event) => {
    background = (event as CustomEvent<string>).detail;
    apply();
  });
  window.addEventListener('themepreference', apply);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
}
