import { emailSchema, type IdentityProvider } from '@app/contracts';
import { AppError, notFound, unavailable } from '@app/core';
import { Inject, Injectable, Logger } from '@nestjs/common';
import * as oidc from 'openid-client';
import { z } from 'zod';
import { authConfig, type AuthConfig, type ProviderCredentials, providerCredentials } from './config';
import type { ProviderFlow } from './cookies';
import type { ExternalAccount } from './identities.service';

type Claims = Omit<ExternalAccount, 'provider' | 'locale'>;
interface Provider {
  issuer: string;
  scope: string;
  toClaims(token: unknown): Claims;
}

const text = z.string().trim().min(1).max(256).optional().catch(undefined);
const googleClaims = z.object({
  sub: z.string().min(1).max(255),
  email: emailSchema.optional().catch(undefined),
  email_verified: z.boolean().catch(false),
  name: text,
});
/**
 * `sub` is not the Telegram user id. The id comes in a claim of its own, and it must be the subject: the Mini App and
 * the bot know the person only by it.
 */
const telegramClaims = z.object({
  id: z.union([z.int().positive(), z.string().regex(/^\d+$/)]).transform(String),
  name: text,
  preferred_username: text,
});

const providers: Record<IdentityProvider, Provider> = {
  google: {
    issuer: 'https://accounts.google.com',
    scope: 'openid email profile',
    toClaims(token) {
      const { sub, email, email_verified: emailVerified, name } = googleClaims.parse(token);
      return { subject: sub, email, emailVerified, profile: { name, email } };
    },
  },
  telegram: {
    issuer: 'https://oauth.telegram.org',
    scope: 'openid profile',
    toClaims(token) {
      const { id, name, preferred_username: username } = telegramClaims.parse(token);
      return { subject: id, emailVerified: false, profile: { name, username } };
    },
  },
};

/** The protocol part of sign-in with a provider: authorization code with PKCE, state and nonce. */
@Injectable()
export class OidcClient {
  private readonly logger = new Logger(OidcClient.name);
  private readonly credentials: ReadonlyMap<IdentityProvider, ProviderCredentials>;
  private readonly discovered = new Map<IdentityProvider, Promise<oidc.Configuration>>();

  constructor(@Inject(authConfig.token) private readonly config: AuthConfig) {
    this.credentials = providerCredentials(config);
  }

  get enabled(): IdentityProvider[] {
    return [...this.credentials.keys()];
  }

  async start(
    provider: IdentityProvider,
  ): Promise<{ authorizationUrl: string; checks: Pick<ProviderFlow, 'state' | 'nonce' | 'codeVerifier'> }> {
    const configuration = await this.configuration(provider);
    const checks = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      codeVerifier: oidc.randomPKCECodeVerifier(),
    };
    const authorizationUrl = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.redirectUri(provider).href,
      scope: providers[provider].scope,
      state: checks.state,
      nonce: checks.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(checks.codeVerifier),
      code_challenge_method: 'S256',
    });
    return { authorizationUrl: authorizationUrl.href, checks };
  }

  /** Trades the callback for the proven identity. Whatever does not check out is one error: `sign_in_failed`. */
  async finish(provider: IdentityProvider, query: Record<string, string | undefined>, flow: ProviderFlow) {
    const configuration = await this.configuration(provider);
    // Built from our own address, not from the request, whose host header a proxy or a client may change.
    const callback = this.redirectUri(provider);
    for (const [name, value] of Object.entries(query)) if (value !== undefined) callback.searchParams.set(name, value);
    try {
      const tokens = await oidc.authorizationCodeGrant(configuration, callback, {
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        pkceCodeVerifier: flow.codeVerifier,
      });
      return providers[provider].toClaims(tokens.claims());
    } catch (cause) {
      throw new AppError('sign_in_failed', 401, { cause });
    }
  }

  private redirectUri(provider: IdentityProvider): URL {
    return new URL(`/api/auth/providers/${provider}/callback`, this.config.PUBLIC_URL);
  }

  /** Discovered on first use and kept. A failure is not kept: the next sign-in tries again. */
  private async configuration(provider: IdentityProvider): Promise<oidc.Configuration> {
    const credentials = this.credentials.get(provider);
    if (!credentials) throw notFound();
    const { clientId, clientSecret } = credentials;
    let discovery = this.discovered.get(provider);
    if (!discovery) {
      discovery = oidc.discovery(
        new URL(providers[provider].issuer),
        clientId,
        undefined,
        oidc.ClientSecretPost(clientSecret),
        { timeout: 10, execute: [oidc.enableNonRepudiationChecks] },
      );
      this.discovered.set(provider, discovery);
    }
    try {
      return await discovery;
    } catch (cause) {
      if (this.discovered.get(provider) === discovery) this.discovered.delete(provider);
      this.logger.warn(`Provider ${provider} is not available`, cause);
      throw unavailable(undefined, cause);
    }
  }
}
