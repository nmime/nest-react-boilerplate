import { type InputOf, meApi } from '@app/contracts';
import { CurrentUser, Input, type Principal, Route } from '@app/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Controller, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { getConnections, getMe } from './accounts';
import { AuthCookies } from './cookies';
import { IdentitiesService } from './identities.service';
import { PasswordService } from './password.service';
import { ProviderSignInService } from './provider-sign-in.service';
import { SessionsService } from './sessions.service';
import { TelegramAccounts } from './telegram.service';
import { UsersService } from './users.service';

@Controller()
export class MeController {
  constructor(
    private readonly em: EntityManager,
    private readonly cookies: AuthCookies,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly identities: IdentitiesService,
    private readonly providers: ProviderSignInService,
    private readonly telegram: TelegramAccounts,
  ) {}

  @Route(meApi.get)
  get(@CurrentUser() { userId }: Principal) {
    return getMe(this.em, userId);
  }

  @Route(meApi.update)
  async update(@Input() { body }: InputOf<typeof meApi.update>, @CurrentUser() { userId }: Principal) {
    await this.users.update(userId, body);
    return getMe(this.em, userId);
  }

  @Route(meApi.changePassword)
  async changePassword(@Input() { body }: InputOf<typeof meApi.changePassword>, @CurrentUser() principal: Principal) {
    await this.passwords.change(principal, body);
  }

  @Route(meApi.sessions)
  async listSessions(@CurrentUser() principal: Principal) {
    return { items: await this.sessions.list(principal) };
  }

  @Route(meApi.revokeSession)
  async revokeSession(
    @Input() { params }: InputOf<typeof meApi.revokeSession>,
    @CurrentUser() { userId, sessionId }: Principal,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.sessions.revoke(userId, params.id);
    if (params.id === sessionId) this.cookies.clearSession(reply);
  }

  @Route(meApi.revokeOtherSessions)
  async revokeOtherSessions(@CurrentUser() { userId, sessionId }: Principal) {
    await this.sessions.revokeAll(this.em, userId, sessionId);
  }

  @Route(meApi.connections)
  async connections(@CurrentUser() { userId }: Principal) {
    return { items: await getConnections(this.em, userId) };
  }

  @Route(meApi.startConnection)
  async startConnection(
    @Input() { params, body }: InputOf<typeof meApi.startConnection>,
    @CurrentUser() { sessionId }: Principal,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const { authorizationUrl, flow } = await this.providers.start(params.provider, body.returnTo, sessionId);
    this.cookies.setFlow(reply, flow);
    return { authorizationUrl };
  }

  @Route(meApi.createTelegramLink)
  createTelegramLink(@CurrentUser() { userId }: Principal) {
    return this.telegram.createLink(userId);
  }

  @Route(meApi.removeConnection)
  async removeConnection(
    @Input() { params }: InputOf<typeof meApi.removeConnection>,
    @CurrentUser() { userId }: Principal,
  ) {
    await this.identities.disconnect(userId, params.provider);
  }
}
