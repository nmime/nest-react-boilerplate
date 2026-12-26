import { describe, expect, it } from 'vitest';
import { authConfig, providerCredentials, telegramAuthConfig } from './config';

const production = {
  NODE_ENV: 'production',
  PUBLIC_URL: 'https://app.example.com/',
  COOKIE_SECRET: 'x'.repeat(32),
};

describe('auth configuration', () => {
  it('needs nothing in development', () => {
    const config = authConfig.load({});
    expect(config.PUBLIC_URL).toBe('http://localhost:5173');
    expect(providerCredentials(config).size).toBe(0);
  });

  it('refuses development values and plain http in production', () => {
    expect(authConfig.load(production).PUBLIC_URL).toBe('https://app.example.com');
    expect(() => authConfig.load({ NODE_ENV: 'production' })).toThrow(/PUBLIC_URL[^]*COOKIE_SECRET/);
    expect(() => authConfig.load({ ...production, COOKIE_SECRET: authConfig.load({}).COOKIE_SECRET })).toThrow(
      'development value',
    );
    expect(() => authConfig.load({ ...production, PUBLIC_URL: 'http://app.example.com' })).toThrow('https');
    expect(() => authConfig.load({ ...production, PUBLIC_URL: 'https://app.example.com/app' })).toThrow('origin');
  });

  it('turns a provider on with both of its values, and tolerates a line break after the bot token', () => {
    const load = (env: NodeJS.ProcessEnv) => providerCredentials(authConfig.load(env));
    expect([...load({ GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: ' secret ' })]).toEqual([
      ['google', { clientId: 'id', clientSecret: 'secret' }],
    ]);
    expect(() => load({ TELEGRAM_CLIENT_ID: 'id' })).toThrow('TELEGRAM_CLIENT_SECRET');
    expect(telegramAuthConfig.load({ TELEGRAM_BOT_TOKEN: '1:abc\n' }).TELEGRAM_BOT_TOKEN).toBe('1:abc');
  });
});
