import { ApiError } from './api/api-error';

const reloadKey = 'stale-chunk-reload-at';
const reloadWindowMs = 5 * 60_000;
const retryDelayMs = 700;

/** Without session storage nothing would stop a reload loop, so then the page stays as it is. */
function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(reloadKey) ?? 0);
    if (Date.now() - last < reloadWindowMs) return false;
    sessionStorage.setItem(reloadKey, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}

/**
 * Loads a lazy chunk. A failure is tried once more; after that the chunk is probably gone because a new version was
 * deployed, so the page reloads, at most once per five minutes. Otherwise the error goes to the caller.
 *
 * Pages of the router take `reload: false`: the router loads them when a link is merely hovered, and a reload would then
 * lose what is typed. It reloads by itself once such a page is really opened.
 */
export async function importWithRetry<T>(load: () => Promise<T>, { reload = true } = {}): Promise<T> {
  try {
    return await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
  try {
    return await load();
  } catch (cause) {
    // Reloading would replace the page with the error page of the browser. The router does not reload for this error.
    if (!navigator.onLine) throw new ApiError('network', { cause });
    // The page is being replaced: stay pending instead of flashing an error.
    if (reload && reloadOnce()) return new Promise<never>(() => undefined);
    throw cause;
  }
}
