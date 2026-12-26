/** How Telegram started the app. Read without the SDK, so that a normal browser never downloads it. */
export interface Launch {
  raw: string;
  /** Signed proof of who opened the app; the API accepts it once and for a few minutes. */
  initData: string;
  language: string | null;
  /** False after a reload, when `initData` has already been used and the session cookie does the work. */
  fresh: boolean;
}

// boot-theme.ts reads the same key.
const storageKey = 'telegram-launch';

function readUsed(): string | null {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function languageOf(initData: string): string | null {
  try {
    const user: unknown = JSON.parse(new URLSearchParams(initData).get('user') ?? 'null');
    if (typeof user !== 'object' || user === null || !('language_code' in user)) return null;
    return typeof user.language_code === 'string' ? user.language_code : null;
  } catch {
    return null;
  }
}

/** The launch parameters, or null in a normal browser. */
export function readLaunch(): Launch | null {
  const hash = location.hash.slice(1);
  const used = readUsed();
  // The router drops the hash as soon as it opens another page; until then the hash is the newer one.
  const raw = new URLSearchParams(hash).has('tgWebAppPlatform') ? hash : used;
  if (!raw) return null;
  const initData = new URLSearchParams(raw).get('tgWebAppData') ?? '';
  return { raw, initData, language: languageOf(initData), fresh: raw !== used };
}

/** Call once the API has accepted the data: a reload then keeps the session instead of sending the same launch data again. */
export function markUsed({ raw }: Launch): void {
  try {
    sessionStorage.setItem(storageKey, raw);
  } catch {
    // Without storage a reload shows the retry screen.
  }
}
