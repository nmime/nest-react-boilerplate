import { authApi, type InputOf } from '@app/contracts';
import { ClientAddress, Input, MaybeUser, type Principal, Route } from '@app/core';
import { matchLocale } from '@app/i18n';
import { EntityManager } from '@mikro-orm/postgresql';
import { Controller, Headers, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getMe } from './accounts';
import { AuthCookies } from './cookies';
import { OidcClient } from './oidc-client';
import { PasswordService } from './password.service';
import { ProviderSignInService } from './provider-sign-in.service';
import { RegistrationService } from './registration.service';
import { SessionsService } from './sessions.service';
import { TelegramBotName, TelegramMiniApp } from './telegram.service';

@Controller()
export class AuthController {
  constructor(
    private readonly em: EntityManager,
    private readonly cookies: AuthCookies,
    private readonly registration: RegistrationService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly oidc: OidcClient,
    private readonly providers: ProviderSignInService,
    private readonly miniApp: TelegramMiniApp,
    private readonly bot: TelegramBotName,
  ) {}

  @Route(authApi.options)
  async options() {
    return { providers: this.oidc.enabled, telegramBot: await this.bot.get() };
  }

  @Route(authApi.register)
  async register(
    @Input() { body }: InputOf<typeof authApi.register>,
    @ClientAddress() ip: string,
    @Headers('accept-language') language?: string,
  ) {
    await this.registration.register({ ...body, locale: body.locale ?? matchLocale(language) }, ip);
  }

  @Route(authApi.login)
  async login(
    @Input() { body }: InputOf<typeof authApi.login>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { token, userId } = await this.passwords.login(body, this.cookies.clientOf(request));
    this.cookies.setSession(reply, token);
    return getMe(this.em, userId);
  }

  @Route(authApi.logout)
  async logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = this.cookies.sessionToken(request);
    if (token) await this.sessions.end(token);
    this.cookies.clearSession(reply);
  }

  @Route(authApi.verifyEmail)
  async verifyEmail(
    @Input() { body }: InputOf<typeof authApi.verifyEmail>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { token, userId } = await this.registration.confirm(body, this.cookies.clientOf(request));
    this.cookies.setSession(reply, token);
    return getMe(this.em, userId);
  }

  @Route(authApi.resendVerification)
  async resendVerification(@Input() { body }: InputOf<typeof authApi.resendVerification>, @ClientAddress() ip: string) {
    await this.registration.resend(body.email, ip);
  }

  @Route(authApi.forgotPassword)
  async forgotPassword(@Input() { body }: InputOf<typeof authApi.forgotPassword>, @ClientAddress() ip: string) {
    await this.passwords.forgot(body.email, ip);
  }

  @Route(authApi.resetPassword)
  async resetPassword(@Input() { body }: InputOf<typeof authApi.resetPassword>) {
    await this.passwords.reset(body);
  }

  @Route(authApi.startProvider)
  async startProvider(
    @Input() { params, body }: InputOf<typeof authApi.startProvider>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { authorizationUrl, flow } = await this.providers.start(params.provider, body.returnTo);
    this.cookies.setFlow(reply, flow);
    return { authorizationUrl };
  }

  @Route(authApi.finishProvider)
  async finishProvider(
    @Input() { params, query }: InputOf<typeof authApi.finishProvider>,
    @MaybeUser() principal: Principal | null,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { location, signedIn } = await this.providers.finish({
      provider: params.provider,
      query,
      flow: this.cookies.takeFlow(request, reply),
      principal,
      client: this.cookies.clientOf(request),
      locale: matchLocale(request.headers['accept-language']),
    });
    if (signedIn) this.cookies.setSession(reply, signedIn.token);
    reply.header('location', location);
  }

  @Route(authApi.telegramMiniApp)
  async telegramMiniApp(
    @Input() { body }: InputOf<typeof authApi.telegramMiniApp>,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { token, userId } = await this.miniApp.signIn(body.initData, this.cookies.clientOf(request));
    this.cookies.setSession(reply, token, { embedded: true });
    return getMe(this.em, userId);
  }
}
