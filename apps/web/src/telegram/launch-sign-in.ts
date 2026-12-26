import { ApiError, type AppQueryClient, refreshSession } from '@app/client';
import { authApi } from '@app/contracts';
import { type Launch, markUsed } from './launch';

const triesPerWindow = 2;
const windowMs = 30_000;
const pauseMs = 1000;

export const isTemporary = (error: unknown) =>
  error instanceof ApiError && ['network', 'timeout', 'unavailable'].includes(error.code);

export interface LaunchSignIn {
  /** `byHand`: somebody pressed "Try again", so the budget starts anew. */
  (options?: { byHand?: boolean }): Promise<void>;
}

/**
 * Signs in with the launch data. Calls that overlap share one request, because the data works only once. On its own it
 * tries twice in 30 seconds at most, however often the session is lost; after that it rejects with the last failure.
 */
export function createLaunchSignIn(client: AppQueryClient, launch: Launch): LaunchSignIn {
  let tries: number[] = [];
  let failure: unknown = new Error('Not signed in');
  let running: Promise<void> | null = null;

  async function run(): Promise<void> {
    tries = tries.filter((at) => Date.now() - at < windowMs);
    if (tries.length >= triesPerWindow) throw failure;
    tries.push(Date.now());
    try {
      await client.api.call(authApi.telegramMiniApp, { body: { initData: launch.initData } });
      if (!(await refreshSession(client))) throw new Error('The browser did not keep the session cookie');
      markUsed(launch);
    } catch (error) {
      failure = error;
      if (!isTemporary(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
      return run();
    }
  }

  return ({ byHand = false } = {}) => {
    if (byHand && !running) tries = [];
    running ??= run().finally(() => {
      running = null;
    });
    return running;
  };
}
