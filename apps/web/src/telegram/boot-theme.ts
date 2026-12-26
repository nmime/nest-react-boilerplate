/**
 * In Telegram the theme "system" means the theme of Telegram, which can differ from the one of the device.
 * Runs after bootTheme, whose choice it corrects. The Mini App reports later changes with a `telegramtheme` event.
 * Sent as source text like the functions of `@app/client/boot`: it may not refer to anything outside itself.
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
