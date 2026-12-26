const browsers = [
  ['Telegram', /Telegram/],
  ['Edge', /Edg(e|A|iOS)?\//],
  ['Opera', /OPR\//],
  ['Samsung Internet', /SamsungBrowser\//],
  ['Firefox', /(Firefox|FxiOS)\//],
  ['Chrome', /(Chrome|CriOS)\//],
  ['Safari', /Version\/.*Safari\//],
] as const;

const systems = [
  ['Android', /Android/],
  ['iPhone', /iPhone/],
  ['iPad', /iPad/],
  ['Windows', /Windows/],
  ['macOS', /Mac OS X/],
  ['Linux', /Linux/],
] as const;

const nameOf = (names: readonly (readonly [string, RegExp])[], userAgent: string) =>
  names.find(([, pattern]) => pattern.test(userAgent))?.[0];

/** "Chrome, macOS": names only, so there is nothing to translate. Null when the user agent says nothing known. */
export function deviceName(userAgent: string | null): string | null {
  const parts = userAgent ? [nameOf(browsers, userAgent), nameOf(systems, userAgent)].filter(Boolean) : [];
  return parts.join(', ') || null;
}
