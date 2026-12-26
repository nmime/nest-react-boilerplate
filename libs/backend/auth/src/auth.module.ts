import { AuditModule } from '@app/audit';
import { PrincipalResolver } from '@app/core';
import { NotificationsModule } from '@app/notifications';
import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { PurgeExpiredTask } from './cleanup.task';
import { authConfig, telegramAuthConfig } from './config';
import { AuthCookies } from './cookies';
import { IdentitiesService } from './identities.service';
import { MeController } from './me.controller';
import { OidcClient } from './oidc-client';
import { OneTimeTokens } from './one-time-tokens';
import { PasswordService } from './password.service';
import { ProviderSignInService } from './provider-sign-in.service';
import { RegistrationService } from './registration.service';
import { SessionPrincipalResolver, SessionsService } from './sessions.service';
import { TelegramAccounts, TelegramBotName, TelegramMiniApp } from './telegram.service';
import { AuthThrottles } from './throttles';
import { UsersAdminService } from './users-admin.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/** Accounts without HTTP, for a process such as the bot: no controllers and no cookie secret. */
@Module({
  providers: [
    telegramAuthConfig.provider,
    IdentitiesService,
    OneTimeTokens,
    SessionsService,
    TelegramAccounts,
    TelegramBotName,
  ],
  exports: [
    telegramAuthConfig.token,
    IdentitiesService,
    OneTimeTokens,
    SessionsService,
    TelegramAccounts,
    TelegramBotName,
  ],
})
export class AccountsModule {}

/** Accounts, sign-in and the check of every request: binds `PrincipalResolver` for the guard in @app/core. */
@Module({
  imports: [AccountsModule, AuditModule, NotificationsModule],
  controllers: [AuthController, MeController, UsersController],
  providers: [
    authConfig.provider,
    AuthCookies,
    AuthThrottles,
    OidcClient,
    PasswordService,
    ProviderSignInService,
    RegistrationService,
    TelegramMiniApp,
    UsersAdminService,
    UsersService,
    { provide: PrincipalResolver, useClass: SessionPrincipalResolver },
  ],
  exports: [AuthCookies, PrincipalResolver, UsersService],
})
export class AuthModule {}

@Module({ providers: [PurgeExpiredTask] })
export class AuthWorkerModule {}
