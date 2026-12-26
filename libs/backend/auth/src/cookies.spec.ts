import { Internal } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { Controller, Post, Req, Res } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authConfig } from './config';
import { AuthCookies, type ProviderFlow } from './cookies';

const flow: ProviderFlow = { provider: 'google', state: 's', nonce: 'n', codeVerifier: 'v', returnTo: '/notes?a=1' };

@Internal()
@Controller()
class CookieController {
  constructor(private readonly cookies: AuthCookies) {}
  @Post('ordinary') ordinary(@Res({ passthrough: true }) reply: FastifyReply) {
    this.cookies.setSession(reply, 'token');
  }
  @Post('embedded') embedded(@Res({ passthrough: true }) reply: FastifyReply) {
    this.cookies.setSession(reply, 'token', { embedded: true });
  }
  @Post('clear') clear(@Res({ passthrough: true }) reply: FastifyReply) {
    this.cookies.clearSession(reply);
  }
  @Post('name') name() {
    return { name: this.cookies.sessionName };
  }
  @Post('client') client(@Req() request: FastifyRequest) {
    return this.cookies.clientOf(request);
  }
  @Post('start') start(@Res({ passthrough: true }) reply: FastifyReply) {
    this.cookies.setFlow(reply, flow);
  }
  @Post('take') take(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return { flow: this.cookies.takeFlow(request, reply) ?? null };
  }
}

describe('cookies', () => {
  let app: Awaited<ReturnType<typeof createTestApp>> | undefined;
  afterEach(async () => {
    vi.useRealTimers();
    await app?.close();
  });
  const start = async (PUBLIC_URL: string) => {
    const config = { provide: authConfig.token, useValue: authConfig.load({ PUBLIC_URL }) };
    app = await createTestApp({ controllers: [CookieController], providers: [AuthCookies, config] });
    const post = (url: string, cookies = {}) => app!.inject({ method: 'POST', url, cookies });
    return { post, sent: async (url: string) => [(await post(url)).headers['set-cookie']].flat() };
  };

  it('over https are bound to the host; the other kind of the same name goes away', async () => {
    const { sent, post } = await start('https://app.example.com');
    expect((await post('/name')).json()).toEqual({ name: '__Host-session' });
    const ordinary = '; Path=/; HttpOnly; Secure; SameSite=Lax';
    const embedded = '; Path=/; HttpOnly; Secure; Partitioned; SameSite=None';
    const removed = [
      `__Host-session=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT${ordinary.slice(8)}`,
      `__Host-session=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT${embedded.slice(8)}`,
    ];
    expect(await sent('/clear')).toEqual(removed);
    expect(await sent('/ordinary')).toEqual([...removed, `__Host-session=token; Max-Age=34560000${ordinary}`]);
    expect(await sent('/embedded')).toEqual([...removed, `__Host-session=token; Max-Age=34560000${embedded}`]);
  });

  it('over http have a plain name and no attributes a browser would refuse', async () => {
    const { sent, post } = await start('http://localhost:5173');
    const cookies = (await sent('/embedded')).join('\n');
    expect(cookies).toContain('session=token; Max-Age=34560000; Path=/; HttpOnly; SameSite=Lax');
    expect(cookies).not.toMatch(/Secure|Partitioned|__Host/);
    expect((await post('/client', { session: 'old' })).json()).toMatchObject({ previousToken: 'old' });
  });

  it('carry a provider sign-in once, unchanged and for ten minutes', async () => {
    const { post, sent } = await start('https://app.example.com');
    const [cookie = ''] = await sent('/start');
    expect(cookie).toMatch(/^__Host-sign-in=[^;]+; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax$/);
    const value = cookie.slice('__Host-sign-in='.length, cookie.indexOf(';'));
    const take = async (given: string) => (await post('/take', { '__Host-sign-in': given })).json().flow;

    const answer = await post('/take', { '__Host-sign-in': value });
    expect(answer.json()).toEqual({ flow });
    expect(answer.headers['set-cookie']).toContain('__Host-sign-in=; Max-Age=0');

    const [payload = '', signature] = value.split('.');
    const changed = Buffer.from(payload, 'base64url').toString().replace('/notes', '/admin');
    expect(await take(`${Buffer.from(changed).toString('base64url')}.${signature}`)).toBeNull();
    expect(await take(payload)).toBeNull();
    expect(await take('')).toBeNull();

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 601_000 });
    expect(await take(value)).toBeNull();
  });
});
