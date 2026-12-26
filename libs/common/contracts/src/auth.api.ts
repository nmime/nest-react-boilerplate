import { z } from 'zod';
import { endpoint } from './endpoint';
import {
  currentPasswordSchema,
  displayNameSchema,
  emailSchema,
  localeSchema,
  newPasswordSchema,
  returnToSchema,
  textSchema,
} from './fields';
import { identityProviderSchema, meSchema } from './me.api';

/** Secret part of a link sent by e-mail; valid once and for a short time. */
const oneTimeTokenSchema = z
  .string()
  .min(20)
  .max(256)
  .regex(/^[\w-]+$/);

const providerParams = z.object({ provider: identityProviderSchema });

export const authApi = {
  options: endpoint({
    method: 'GET',
    path: '/api/auth/options',
    access: 'public',
    summary: 'Which ways to sign in this installation offers',
    response: z.object({
      providers: z.array(identityProviderSchema),
      telegramBot: z.string().nullable().describe('Bot user name without @, or null when Telegram is off'),
    }),
  }),
  register: endpoint({
    method: 'POST',
    path: '/api/auth/register',
    access: 'public',
    summary: 'Create an account and send a confirmation e-mail; the answer is the same for a known address',
    body: z.object({
      email: emailSchema,
      password: newPasswordSchema,
      displayName: displayNameSchema,
      locale: localeSchema.optional(),
    }),
  }),
  login: endpoint({
    method: 'POST',
    path: '/api/auth/login',
    access: 'public',
    summary: 'Sign in with e-mail and password; sets the session cookie',
    body: z.object({ email: emailSchema, password: currentPasswordSchema }),
    response: meSchema,
  }),
  logout: endpoint({
    method: 'POST',
    path: '/api/auth/logout',
    access: 'public',
    summary: 'End the current session, if any, and clear the cookie',
  }),
  verifyEmail: endpoint({
    method: 'POST',
    path: '/api/auth/email/verify',
    access: 'public',
    summary: 'Confirm an address with the token from the e-mail and the password of the account; signs in',
    body: z.object({ token: oneTimeTokenSchema, password: currentPasswordSchema }),
    response: meSchema,
  }),
  resendVerification: endpoint({
    method: 'POST',
    path: '/api/auth/email/resend',
    access: 'public',
    summary: 'Send the confirmation e-mail again; the answer is the same for an unknown address',
    body: z.object({ email: emailSchema }),
  }),
  forgotPassword: endpoint({
    method: 'POST',
    path: '/api/auth/password/forgot',
    access: 'public',
    summary: 'Send a password reset e-mail; the answer is the same for an unknown address',
    body: z.object({ email: emailSchema }),
  }),
  resetPassword: endpoint({
    method: 'POST',
    path: '/api/auth/password/reset',
    access: 'public',
    summary: 'Set a new password with the token from the e-mail and sign out every session',
    body: z.object({ token: oneTimeTokenSchema, password: newPasswordSchema }),
  }),
  startProvider: endpoint({
    method: 'POST',
    path: '/api/auth/providers/:provider/start',
    access: 'public',
    summary: 'Begin sign-in with a provider; the browser goes to the returned URL and comes back to returnTo',
    params: providerParams,
    body: z.object({ returnTo: returnToSchema.default('/') }),
    response: z.object({ authorizationUrl: z.url() }),
  }),
  finishProvider: endpoint({
    method: 'GET',
    path: '/api/auth/providers/:provider/callback',
    access: 'public',
    status: 302,
    summary: 'The provider sends the browser here; answers with a redirect into the app',
    params: providerParams,
    query: z.object({
      code: textSchema().max(4096).optional(),
      state: textSchema().max(1024).optional(),
      iss: textSchema().max(1024).optional(),
      error: textSchema().max(256).optional(),
      error_description: textSchema().max(2048).optional(),
    }),
  }),
  telegramMiniApp: endpoint({
    method: 'POST',
    path: '/api/auth/telegram/mini-app',
    access: 'public',
    summary: 'Sign in with the signed launch data of the Telegram Mini App; sets the session cookie',
    body: z.object({ initData: textSchema().min(1).max(8192) }),
    response: meSchema,
  }),
};
