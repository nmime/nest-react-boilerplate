import { endpoint, type InputOf, isoDate } from '@app/contracts';
import { Controller, Res } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyReply } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createTestApp } from '../testing';
import { ClientAddress, Input, Route } from './route';

const item = z.object({ id: z.string(), createdAt: isoDate });
const api = {
  update: endpoint({
    method: 'PUT',
    path: '/api/items/:id',
    access: 'public',
    summary: 'Update',
    status: 201,
    params: z.object({ id: z.string().min(2) }),
    query: z.object({ limit: z.coerce.number().max(10).default(5) }),
    body: z.object({ name: z.string().min(1), tags: z.array(z.string()).optional() }),
    response: item,
  }),
  broken: endpoint({ method: 'GET', path: '/api/broken', access: 'public', summary: 'Broken', response: item }),
  silent: endpoint({ method: 'POST', path: '/api/silent', access: 'public', summary: 'Nothing to say' }),
  optional: endpoint({
    method: 'POST',
    path: '/api/optional',
    access: 'public',
    summary: 'Body with defaults',
    body: z.object({ returnTo: z.string().default('/') }),
    response: z.object({ returnTo: z.string() }),
  }),
  callback: endpoint({ method: 'GET', path: '/api/callback', access: 'public', status: 302, summary: 'Redirect' }),
};
const received: unknown[] = [];

@Controller()
class ItemsController {
  @Route(api.update)
  async update(@Input() input: InputOf<typeof api.update>, @ClientAddress() address: string) {
    received.push(input, address);
    return { id: input.params.id, createdAt: new Date(0), passwordHash: 'x' };
  }

  @Route(api.broken)
  broken() {
    return JSON.parse('{"id":1,"secret":"hidden"}');
  }

  @Route(api.silent)
  silent() {}

  @Route(api.optional)
  optional(@Input() { body }: InputOf<typeof api.optional>) {
    return body;
  }

  @Route(api.callback)
  callback(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.setCookie('session', 'abc', { path: '/', httpOnly: true }).header('location', '/notes');
  }
}

/** Never instantiated: `tsc` proves these handlers are rejected. */
export class RejectedByTheCompiler {
  // @ts-expect-error the result misses createdAt
  @Route(api.broken)
  wrongResult() {
    return { id: 'a' };
  }

  // @ts-expect-error the endpoint has no `body.title`
  @Route(api.update)
  wrongInput(_input: { body: { title: string } }) {
    return { id: 'a', createdAt: new Date() };
  }

  // @ts-expect-error the endpoint declares no response
  @Route(api.silent)
  unexpectedResult() {
    return 'text';
  }

  // @ts-expect-error a missing result is a mistake when a response is declared
  @Route(api.broken)
  async missingResult() {}
}

describe('@Route', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp({ controllers: [ItemsController] });
  });
  afterAll(() => app.close());

  it('parses input, strips unknown fields both ways and uses the declared status', async () => {
    const answer = await app.inject({
      method: 'PUT',
      url: '/api/items/ab?limit=7&debug=1',
      payload: { name: 'n', isAdmin: true },
    });
    expect(answer.statusCode).toBe(201);
    expect(answer.json()).toEqual({ id: 'ab', createdAt: '1970-01-01T00:00:00.000Z' });
    expect(received).toEqual([{ params: { id: 'ab' }, query: { limit: 7 }, body: { name: 'n' } }, '127.0.0.1']);
  });

  it('reports every invalid field with 422', async () => {
    const answer = await app.inject({
      method: 'PUT',
      url: '/api/items/a?limit=11',
      payload: { name: '', tags: ['ok', 5] },
    });
    expect(answer.statusCode).toBe(422);
    expect(answer.headers['content-type']).toContain('application/problem+json');
    const problem = answer.json();
    expect(problem).toMatchObject({ code: 'validation_failed', type: 'urn:problem:validation_failed', status: 422 });
    expect(problem.errors.map((error: { path: string }) => error.path)).toEqual(['id', 'limit', 'name', 'tags.1']);
  });

  it('translates field messages', async () => {
    const answer = await app.inject({
      method: 'PUT',
      url: '/api/items/ab',
      headers: { 'accept-language': 'ru-RU,ru;q=0.9' },
      payload: { name: 5 },
    });
    expect(answer.json().errors[0].message).toMatch(/[а-я]/i);
  });

  it('answers 500 without the value when a result does not fit its schema', async () => {
    const answer = await app.inject('/api/broken');
    expect(answer.statusCode).toBe(500);
    expect(answer.json().code).toBe('internal');
    expect(answer.body).not.toContain('hidden');
    expect(answer.body).not.toContain('createdAt');
  });

  it('answers 204 without a response schema and accepts a missing optional body', async () => {
    const silent = await app.inject({ method: 'POST', url: '/api/silent' });
    expect([silent.statusCode, silent.body]).toEqual([204, '']);
    const optional = await app.inject({ method: 'POST', url: '/api/optional' });
    expect([optional.statusCode, optional.json()]).toEqual([200, { returnTo: '/' }]);
  });

  it('lets a handler redirect and set cookies through the reply', async () => {
    const answer = await app.inject('/api/callback');
    expect(answer.statusCode).toBe(302);
    expect(answer.headers.location).toBe('/notes');
    expect(answer.headers['set-cookie']).toContain('session=abc');
  });
});
