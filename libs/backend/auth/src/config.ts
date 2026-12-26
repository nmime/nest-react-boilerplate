import type { IdentityProvider } from '@app/contracts';
import { ConfigError, type ConfigOf, defineConfig, secret } from '@app/core';
import { z } from 'zod';

const optional = () => z.string().trim().min(1).optional();

export const authConfig = defineConfig('auth', (mode) => {
  const publicUrl = z
    .url({ protocol: /^https?$/, error: 'must be an http(s) URL' })
    .refine((url) => new URL(url).pathname === '/' && !new URL(url).search, 'must be an origin without a path')
    .refine((url) => !mode.hardened || url.startsWith('https:'), 'must use https')
    .transform((url) => new URL(url).origin);
  return {
    /** Origin of the web app: links in e-mails, redirect addresses, and whether cookies are `Secure`. */
    PUBLIC_URL: mode.hardened ? publicUrl : publicUrl.default('http://localhost:5173'),
    COOKIE_SECRET: secret('development-cookie-secret-never-use-it', mode),
    GOOGLE_CLIENT_ID: optional(),
    GOOGLE_CLIENT_SECRET: optional(),
    TELEGRAM_CLIENT_ID: optional(),
    TELEGRAM_CLIENT_SECRET: optional(),
  };
});
export type AuthConfig = ConfigOf<typeof authConfig>;

/** Mini App sign-in and links to the bot; the same token the bot runs with. */
export const telegramAuthConfig = defineConfig('auth-telegram', () => ({
  TELEGRAM_BOT_TOKEN: z
    .string()
    .trim()
    .regex(/^\d+:[\w-]+$/, 'must be a bot token')
    .optional(),
}));
export type TelegramAuthConfig = ConfigOf<typeof telegramAuthConfig>;

export interface ProviderCredentials {
  clientId: string;
  clientSecret: string;
}

/** The providers that are on. Half of a pair is a mistake and stops the start. */
export function providerCredentials(config: AuthConfig): ReadonlyMap<IdentityProvider, ProviderCredentials> {
  const pairs = [
    ['google', 'GOOGLE', config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET],
    ['telegram', 'TELEGRAM', config.TELEGRAM_CLIENT_ID, config.TELEGRAM_CLIENT_SECRET],
  ] as const;
  const enabled = new Map<IdentityProvider, ProviderCredentials>();
  for (const [provider, prefix, clientId, clientSecret] of pairs) {
    if (clientId && clientSecret) enabled.set(provider, { clientId, clientSecret });
    else if (clientId ?? clientSecret) {
      throw new ConfigError(`Set both ${prefix}_CLIENT_ID and ${prefix}_CLIENT_SECRET, or neither`);
    }
  }
  return enabled;
}
