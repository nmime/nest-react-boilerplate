/*
 * What index.html runs before the first paint, as one small blocking file written by the Vite configs. The functions are
 * sent as source text, so none of them may refer to anything outside itself.
 */

/** The content security policy forbids `new Function`. zod would try it once, and every page would report a violation. */
export function configureZod(): void {
  Object.assign(globalThis, { __zod_globalConfig: { jitless: true } });
}

/**
 * Applies the saved theme before the first paint and keeps it in step with the system and with other tabs.
 * Calling it again is harmless.
 */
export function bootTheme(): void {
  const root = document.documentElement;
  if (root.dataset['themePreference']) return;
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function apply(wanted: string | null) {
    const preference = wanted === 'light' || wanted === 'dark' ? wanted : 'system';
    const theme = preference === 'system' ? (systemDark.matches ? 'dark' : 'light') : preference;
    root.dataset['themePreference'] = preference;
    root.dataset['theme'] = theme;
    root.style.colorScheme = theme;
  }

  let saved: string | null = null;
  try {
    saved = localStorage.getItem('theme');
  } catch {
    // Storage is blocked: follow the system.
  }
  apply(saved);
  systemDark.addEventListener('change', () => apply(root.dataset['themePreference'] ?? null));
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme') apply(event.newValue);
  });
  window.addEventListener('themepreference', (event) => apply((event as CustomEvent<string>).detail));
}

/**
 * Shows the message of the boot shell in index.html when the app cannot start: a file is missing, the start fails or
 * takes too long.
 */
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
