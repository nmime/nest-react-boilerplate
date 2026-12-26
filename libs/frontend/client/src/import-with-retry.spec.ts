import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importWithRetry } from './import-with-retry';

const reload = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  vi.spyOn(location, 'reload').mockImplementation(reload.mockClear());
});
afterEach(() => vi.useRealTimers());

const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

it('tries a failed chunk once more', async () => {
  const load = vi.fn(async () => 'page').mockImplementationOnce(gone);
  const result = importWithRetry(load);
  await vi.advanceTimersByTimeAsync(1000);
  await expect(result).resolves.toBe('page');
  expect(reload).not.toHaveBeenCalled();
});

it('reloads for a missing chunk, once per five minutes', async () => {
  void importWithRetry(gone);
  await vi.advanceTimersByTimeAsync(1000);
  expect(reload).toHaveBeenCalledTimes(1);

  const again = expect(importWithRetry(gone)).rejects.toThrow('Failed to fetch');
  await vi.advanceTimersByTimeAsync(1000);
  await again;
  expect(reload).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(5 * 60_000);
  void importWithRetry(gone);
  await vi.advanceTimersByTimeAsync(1000);
  expect(reload).toHaveBeenCalledTimes(2);
});

it.each([
  ['for a page of the router, which may only be preloading', { reload: false }, true, 'Failed to fetch'],
  ['while offline', {}, false, 'network'],
])('does not reload %s', async (_name, options, online, message) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  const result = expect(importWithRetry(gone, options)).rejects.toThrow(message);
  await vi.advanceTimersByTimeAsync(1000);
  await result;
  expect(reload).not.toHaveBeenCalled();
});
