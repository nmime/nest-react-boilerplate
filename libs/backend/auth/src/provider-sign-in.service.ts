import type { authApi, IdentityProvider, InputOf } from '@app/contracts';
import { AppError, type Principal, unauthorized } from '@app/core';
import { UnitOfWork } from '@app/database';
import type { Locale } from '@app/i18n';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { authConfig, type AuthConfig } from './config';
import type { ProviderFlow } from './cookies';
import { IdentitiesService } from './identities.service';
import { OidcClient } from './oidc-client';
import type { Client, SignedIn } from './sessions.service';

interface Callback {
  provider: IdentityProvider;
  query: InputOf<typeof authApi.finishProvider>['query'];
  flow: ProviderFlow | undefined;
  principal: Principal | null;
  client: Client;
  locale: Locale;
}

/** Signing in with a provider, and linking one to an account that is signed in. */
@Injectable()
export class ProviderSignInService {
  private readonly logger = new Logger(ProviderSignInService.name);

  constructor(
    @Inject(authConfig.token) private readonly config: AuthConfig,
    private readonly oidc: OidcClient,
    private readonly identities: IdentitiesService,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /** Give the `sessionId` to link the provider to the account of that session. */
  async start(
    provider: IdentityProvider,
    returnTo: string,
    sessionId?: string,
  ): Promise<{ authorizationUrl: string; flow: ProviderFlow }> {
    const { authorizationUrl, checks } = await this.oidc.start(provider);
    return { authorizationUrl, flow: { provider, returnTo, sessionId, ...checks } };
  }

  /** The browser itself is waiting, so an error is a redirect too: into the app, with `?error=<problem code>`. */
  async finish(callback: Callback): Promise<{ location: string; signedIn?: SignedIn }> {
    const { flow } = callback;
    const returnTo = flow?.returnTo ?? '/';
    try {
      const signedIn = await this.complete(callback);
      return { location: this.inApp(returnTo), signedIn };
    } catch (error) {
      const { code, cause } = error instanceof AppError ? error : { code: 'internal', cause: error };
      if (code === 'internal') this.logger.error('Provider sign-in failed', cause);
      // The message only: these errors carry tokens' claims, which are personal data.
      const reason = cause instanceof Error ? cause.message : undefined;
      if (code !== 'internal')
        this.logger.warn('Provider sign-in refused', { provider: callback.provider, code, reason });
      return { location: flow?.sessionId ? this.inApp(returnTo, { error: code }) : this.signInPage(code, returnTo) };
    }
  }

  private async complete({ provider, query, flow, principal, client, locale }: Callback) {
    if (!flow || flow.provider !== provider) throw unauthorized(undefined, 'sign_in_failed');
    // Another account may have signed in here since the start; nothing may be linked to it.
    if (flow.sessionId && principal?.sessionId !== flow.sessionId) throw unauthorized();
    const external = { provider, locale, ...(await this.oidc.finish(provider, query, flow)) };
    if (!flow.sessionId) return this.identities.signIn(external, client);
    if (principal) await this.unitOfWork.run((em) => this.identities.connect(em, principal.userId, external));
    return undefined;
  }

  private signInPage(error: string, returnTo: string): string {
    const page = /^\/admin(?:[/?#]|$)/.test(returnTo) ? '/admin/sign-in' : '/sign-in';
    return this.inApp(page, returnTo === '/' ? { error } : { error, returnTo });
  }

  private inApp(path: string, parameters: Record<string, string> = {}): string {
    const url = new URL(path, this.config.PUBLIC_URL);
    if (url.origin !== this.config.PUBLIC_URL) return this.config.PUBLIC_URL;
    for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
    return url.href;
  }
}
