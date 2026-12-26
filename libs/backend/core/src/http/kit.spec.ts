import { once } from 'node:events';
import type { IncomingMessage } from 'node:http';
import { connect } from 'node:net';
import { AsyncLocalStorage } from 'node:async_hooks';
import { endpoint, problemSchema } from '@app/contracts';
import { Controller, Get, Logger, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AppError, conflict, forbidden, notFound } from '../errors';
import { requestContext } from '../request-context';
import { createTestApp } from '../testing';
import { Input, Internal, Route } from './route';

const get = (path: string) => endpoint({ method: 'GET', path: `/api/${path}`, access: 'public', summary: path });
const api = {
  context: endpoint({
    method: 'POST',
    path: '/api/context',
    access: 'public',
    summary: 'Context',
    body: z.object({ text: z.string() }),
    response: z.object({ requestId: z.string().optional(), middleware: z.string().optional() }),
  }),
  missing: get('missing'),
  taken: get('taken'),
  crash: get('crash'),
  duplicate: get('duplicate'),
  down: get('items/:id/down'),
};
const middlewareContext = new AsyncLocalStorage<string>();

@Controller()
class ProblemsController {
  @Route(api.context)
  context(@Input() _input: object) {
    return { requestId: requestContext.current()?.requestId, middleware: middlewareContext.getStore() };
  }
  @Route(api.missing)
  missing() {
    throw notFound();
  }
  @Route(api.taken)
  taken() {
    throw conflict('Title is taken');
  }
  @Route(api.crash)
  crash() {
    throw new Error('password of db is 123');
  }
  @Route(api.duplicate)
  duplicate() {
    throw new Error('insert failed', { cause: Object.assign(new Error('duplicate key'), { code: '23505' }) });
  }
  @Route(api.down)
  down() {
    throw new AppError('unavailable', 503, { cause: new Error('connection refused') });
  }
  @Internal()
  @Get('hook')
  hook() {
    return 'ok';
  }
}

@Module({ controllers: [ProblemsController] })
class ProblemsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((request: IncomingMessage, _reply: unknown, next: () => void) => {
        if (request.headers['x-fail']) throw forbidden();
        middlewareContext.run('kept', next);
      })
      .forRoutes(ProblemsController);
  }
}

describe('HTTP kit', () => {
  let app: NestFastifyApplication;
  const env = { CORS_ORIGINS: 'https://app.example.com' };
  beforeAll(async () => {
    app = await createTestApp({ imports: [ProblemsModule] }, { env });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => app.close());

  it('answers with a problem body in the language of the client', async () => {
    const english = await app.inject('/api/missing');
    expect(english.statusCode).toBe(404);
    expect(english.headers['content-type']).toContain('application/problem+json');
    expect(problemSchema.parse(english.json())).toEqual({
      type: 'urn:problem:not_found',
      title: 'Not found',
      status: 404,
      detail: 'This does not exist, or it has been deleted.',
      code: 'not_found',
      requestId: english.headers['x-request-id'],
    });
    const russian = await app.inject({ url: '/api/missing', headers: { 'accept-language': 'ru' } });
    expect(russian.json().title).toBe('Не найдено');
  });

  it('sends an explicit detail, and hides the cause of an unexpected error', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    expect((await app.inject('/api/taken')).json()).toMatchObject({ status: 409, detail: 'Title is taken' });
    expect(log).not.toHaveBeenCalled();
    const crash = await app.inject('/api/crash');
    expect(crash.json()).toMatchObject({ status: 500, code: 'internal' });
    expect(crash.body).not.toContain('password');
    expect(log).toHaveBeenCalledWith('Request failed', expect.objectContaining({ message: 'password of db is 123' }));
  });

  it('handles an error thrown by a middleware', async () => {
    const answer = await app.inject({ url: '/api/missing', headers: { 'x-fail': '1' } });
    expect(answer.statusCode).toBe(403);
    expect(answer.json()).toMatchObject({ code: 'forbidden', requestId: answer.headers['x-request-id'] });
  });

  it('reports a unique violation as a conflict', async () => {
    expect((await app.inject('/api/duplicate')).json()).toMatchObject({ status: 409, code: 'conflict' });
  });

  it.each([
    ['unknown route', { url: '/api/nothing' }, 404, 'not_found'],
    ['malformed URL', { url: '/api/items/%zz/down' }, 400, 'bad_request'],
    ['malformed JSON', { url: '/api/context', payload: '{', contentType: 'application/json' }, 400, 'bad_request'],
    [
      'unknown body type',
      { url: '/api/context', payload: 'x', contentType: 'text/csv' },
      415,
      'unsupported_media_type',
    ],
    ['large body', { url: '/api/context', payload: { text: 'x'.repeat(1_100_000) } }, 413, 'payload_too_large'],
  ])('answers a %s with a problem body', async (_, { url, ...rest }, status, code) => {
    const { payload, contentType } = { payload: undefined, contentType: undefined, ...rest };
    const answer = await app.inject({
      method: payload ? 'POST' : 'GET',
      url,
      payload,
      headers: { origin: 'https://app.example.com', ...(contentType ? { 'content-type': contentType } : {}) },
    });
    expect(answer.statusCode).toBe(status);
    expect(answer.headers['content-type']).toContain('application/problem+json');
    expect(answer.headers['x-request-id']).toBe(answer.json().requestId);
    expect(answer.json().code).toBe(code);
  });

  it('keeps a valid request id and replaces an unsafe one', async () => {
    const kept = await app.inject({ url: '/api/missing', headers: { 'x-request-id': 'trace-12345678' } });
    expect([kept.headers['x-request-id'], kept.json().requestId]).toEqual(['trace-12345678', 'trace-12345678']);
    const replaced = await app.inject({ url: '/api/missing', headers: { 'x-request-id': 'bad id\t{}' } });
    expect(replaced.headers['x-request-id']).toMatch(/^[\da-f-]{36}$/);
  });

  it('forbids caching of API answers and sets security headers, on errors too', async () => {
    const { headers } = await app.inject('/api/missing');
    expect(headers['cache-control']).toBe('no-store');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
    expect(headers['strict-transport-security']).toMatch(/^max-age=\d+$/);
  });

  it('allows only listed origins', async () => {
    const preflight = (origin: string) =>
      app.inject({
        method: 'OPTIONS',
        url: '/api/context',
        headers: { origin, 'access-control-request-method': 'PUT' },
      });
    const allowed = await preflight('https://app.example.com');
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers).toMatchObject({
      'access-control-allow-origin': 'https://app.example.com',
      'access-control-allow-credentials': 'true',
    });
    expect((await preflight('https://evil.example')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it('writes one line per request with the route pattern, and none for probes', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    await app.inject('/live');
    await app.inject('/ready');
    await app.inject({ url: '/api/items/secret-token/down?key=1', headers: { 'x-request-id': 'request-1' } });
    await vi.waitFor(() => expect(log).toHaveBeenCalledOnce());
    expect(log.mock.calls[0]).toEqual([
      'GET /api/items/:id/down 503',
      {
        method: 'GET',
        route: '/api/items/:id/down',
        status: 503,
        durationMs: expect.any(Number),
        requestId: 'request-1',
        userId: undefined,
      },
    ]);
  });

  it('keeps the request and middleware context when the body arrives late', async () => {
    await app.listen(0, '127.0.0.1');
    const socket = connect(Number(new URL(await app.getUrl()).port), '127.0.0.1');
    socket.write(
      'POST /api/context HTTP/1.1\r\nhost: x\r\nconnection: close\r\nx-request-id: split-body\r\n' +
        'content-type: application/json\r\ncontent-length: 12\r\n\r\n',
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    socket.write('{"text":"a"}');
    let text = '';
    socket.on('data', (chunk) => (text += chunk));
    await once(socket, 'close');
    expect(text).toContain('{"requestId":"split-body","middleware":"kept"}');
  });
});

describe('rate limit in the kit', () => {
  it('answers 429 readable by the calling origin, and never limits probes and internal routes', async () => {
    const env = { CORS_ORIGINS: 'https://app.example.com' };
    const app = await createTestApp({ imports: [ProblemsModule] }, { env, rateLimit: { burst: 2, perSecond: 0.1 } });
    const headers = { origin: 'https://app.example.com', 'x-forwarded-for': '203.0.113.7' };
    const call = (url: string, more = {}) => app.inject({ url, headers: { ...headers, ...more } });
    expect([(await call('/api/missing')).statusCode, (await call('/api/missing')).statusCode]).toEqual([404, 404]);

    const limited = await call('/api/missing');
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ code: 'rate_limited', type: 'urn:problem:rate_limited' });
    expect(limited.headers).toMatchObject({
      'retry-after': '10',
      'access-control-allow-origin': 'https://app.example.com',
      'x-request-id': limited.json().requestId,
      'x-content-type-options': 'nosniff',
    });
    expect((await call('/api/nothing')).statusCode).toBe(429);
    for (const url of ['/live', '/ready', '/hook']) expect((await call(url)).statusCode).toBe(200);
    expect((await call('/api/missing', { 'x-forwarded-for': '203.0.113.8' })).statusCode).toBe(404);
    await app.close();
  });
});
