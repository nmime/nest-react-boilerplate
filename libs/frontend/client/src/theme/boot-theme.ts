/**
 * Applies the saved theme before the first paint and keeps it in step with the system and with other tabs.
 * The Vite configs also ship its source as a small blocking script, so it must not refer to anything outside itself.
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
