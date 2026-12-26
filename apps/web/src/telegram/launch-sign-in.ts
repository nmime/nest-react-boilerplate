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
 * Signs in with the launch data. The data works only once, so calls that overlap share one request, and once it was
 * accepted only the question who is signed in is repeated. On its own it tries twice in 30 seconds at most, however often
 * the session is lost; after that it rejects with the last failure.
 */
export function createLaunchSignIn(client: AppQueryClient, launch: Launch): LaunchSignIn {
  let tries: number[] = [];
  let failure: unknown = new Error('Not signed in');
  let running: Promise<void> | null = null;
  // The session cookie is set, but the API has not yet said whose it is.
  let accepted = false;

  async function run(): Promise<void> {
    tries = tries.filter((at) => Date.now() - at < windowMs);
    if (tries.length >= triesPerWindow) throw failure;
    tries.push(Date.now());
    try {
      if (!accepted) await client.api.call(authApi.telegramMiniApp, { body: { initData: launch.initData } });
      accepted = true;
      markUsed(launch);
      const user = await refreshSession(client);
      accepted = false;
      if (!user) throw new Error('The browser did not keep the session cookie');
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
