import { createHmac, timingSafeEqual } from 'node:crypto';
import { identityProviderSchema } from '@app/contracts';
import { Inject, Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authConfig, type AuthConfig } from './config';
import type { Client } from './sessions.service';

/** Longer than any session, so that only the server decides when a session ends; browsers allow at most 400 days. */
const sessionCookieSeconds = 400 * 86_400;
const flowSeconds = 600;

const flowSchema = z.object({
  provider: identityProviderSchema,
  state: z.string(),
  nonce: z.string(),
  codeVerifier: z.string(),
  returnTo: z.string(),
  /** Set when a signed-in user links the provider: only this session may finish. */
  sessionId: z.string().optional(),
  expiresAt: z.number(),
});
/** What the callback of a provider needs from the start of the same sign-in. */
export type ProviderFlow = Omit<z.output<typeof flowSchema>, 'expiresAt'>;

/**
 * Over https every name starts with `__Host-`, which binds the cookie to this exact host. Browsers ignore a deletion
 * whose attributes differ from the original, so setting and clearing share one function.
 */
@Injectable()
export class AuthCookies {
  private readonly secure: boolean;
  /** The name of the session cookie where this process is served. */
  readonly sessionName: string;

  constructor(@Inject(authConfig.token) private readonly config: AuthConfig) {
    this.secure = config.PUBLIC_URL.startsWith('https:');
    this.sessionName = this.name('session');
  }

  sessionToken(request: FastifyRequest): string | undefined {
    return request.cookies[this.sessionName] || undefined;
  }

  clientOf(request: FastifyRequest): Client {
    const { ip, headers } = request;
    return { ip, userAgent: headers['user-agent'], previousToken: this.sessionToken(request) };
  }

  /** `embedded`: Telegram Web shows the Mini App in a frame of its own site, where only this kind of cookie works. */
  setSession(reply: FastifyReply, token: string, { embedded = false } = {}): void {
    this.clearSession(reply);
    this.write(reply, 'session', token, sessionCookieSeconds, embedded);
  }

  /** A partitioned and an ordinary cookie of the same name live side by side, so both go. */
  clearSession(reply: FastifyReply): void {
    this.write(reply, 'session', '', 0, false);
    if (this.secure) this.write(reply, 'session', '', 0, true);
  }

  setFlow(reply: FastifyReply, flow: ProviderFlow): void {
    const payload = Buffer.from(JSON.stringify({ ...flow, expiresAt: Date.now() + flowSeconds * 1000 }));
    const text = payload.toString('base64url');
    this.write(reply, 'sign-in', `${text}.${this.sign(text)}`, flowSeconds, false);
  }

  /** Reads the flow and ends it: a callback works once. Undefined when missing, changed or too old. */
  takeFlow(request: FastifyRequest, reply: FastifyReply): ProviderFlow | undefined {
    const [text = '', signature = ''] = (request.cookies[this.name('sign-in')] ?? '').split('.');
    this.write(reply, 'sign-in', '', 0, false);
    const expected = Buffer.from(this.sign(text));
    const given = Buffer.from(signature);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
    const { data } = flowSchema.safeParse(JSON.parse(Buffer.from(text, 'base64url').toString()));
    if (!data || data.expiresAt < Date.now()) return undefined;
    const { expiresAt: _, ...flow } = data;
    return flow;
  }

  private sign(text: string): string {
    return createHmac('sha256', this.config.COOKIE_SECRET).update(`sign-in:${text}`).digest('base64url');
  }

  private name(name: string): string {
    return this.secure ? `__Host-${name}` : name;
  }

  /** Not `reply.setCookie`: it keeps one cookie per name, and an ordinary and a partitioned one may go together. */
  private write(reply: FastifyReply, name: string, value: string, maxAge: number, embedded: boolean): void {
    const partitioned = embedded && this.secure;
    const cookie = reply.server.serializeCookie(this.name(name), value, {
      path: '/',
      httpOnly: true,
      secure: this.secure,
      sameSite: partitioned ? 'none' : 'lax',
      partitioned,
      maxAge,
      ...(maxAge === 0 ? { expires: new Date(0) } : {}),
    });
    reply.header('set-cookie', cookie);
  }
}
