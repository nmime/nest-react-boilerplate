const reloadKey = 'stale-chunk-reload-at';
const reloadWindowMs = 5 * 60_000;
const retryDelayMs = 700;

/** Without session storage nothing would stop a reload loop, so then the page stays as it is. */
function reloadOnce(): boolean {
  if (!navigator.onLine) return false;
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
 */
export async function importWithRetry<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch {
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
  try {
    return await load();
  } catch (error) {
    // The page is being replaced: stay pending instead of flashing an error.
    if (reloadOnce()) return new Promise<never>(() => undefined);
    throw error;
  }
}
