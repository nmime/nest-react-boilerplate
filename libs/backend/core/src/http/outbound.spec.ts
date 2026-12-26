import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { getDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CoreModule } from '../core.module';
import { requestContext } from '../request-context';
import { fetchJson } from './outbound';

const json = (response: ServerResponse, status: number, body: unknown) =>
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

const routes: Record<string, (request: IncomingMessage, response: ServerResponse) => unknown> = {
  '/echo': async (request, response) => {
    const { method, headers } = request;
    json(response, 200, {
      method,
      type: headers['content-type'],
      id: headers['x-request-id'],
      body: await text(request),
    });
  },
  '/refused': (_, response) => json(response, 429, { parameters: { retry_after: 3 } }),
  '/html': (_, response) => response.end('<html>'),
  '/redirect': (_, response) => response.writeHead(302, { location: '/echo' }).end(),
  '/silent': () => {},
  '/stalled': (_, response) => response.write('{"a":'),
  '/endless': (_, response) => {
    const timer = setInterval(() => response.write('x'.repeat(1000)), 1);
    response.on('close', () => clearInterval(timer));
  },
};

describe('fetchJson', () => {
  const server = createServer((request, response) => routes[request.url?.split('?')[0] ?? '']?.(request, response));
  let base = '';
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const schema = z.object({
    method: z.string(),
    type: z.string().optional(),
    id: z.string().optional(),
    body: z.string(),
  });

  it('sends JSON or a form with the current request id and checks the answer', async () => {
    const sent = await requestContext.run({ requestId: 'request-1' }, () =>
      fetchJson(`${base}/echo`, { schema, method: 'POST', body: { a: 1 } }),
    );
    expect(sent).toEqual({ method: 'POST', type: 'application/json', id: 'request-1', body: '{"a":1}' });
    const form = await fetchJson(`${base}/echo`, { schema, method: 'POST', body: new URLSearchParams({ a: '1' }) });
    expect(form).toMatchObject({ type: expect.stringContaining('x-www-form-urlencoded'), body: 'a=1' });
  });

  it('gives access to the status and body of an error answer', async () => {
    await expect(fetchJson(`${base}/refused`, { schema })).rejects.toMatchObject({
      name: 'OutboundError',
      status: 429,
      body: { parameters: { retry_after: 3 } },
    });
  });

  it.each([
    ['an answer that is not JSON', '/html', {}, 'unexpected answer'],
    ['a redirect', '/redirect', {}, 'no answer'],
    ['a server that never answers', '/silent', { timeoutMs: 50 }, 'no complete answer in 50 ms'],
    ['a body that never ends', '/stalled', { timeoutMs: 50 }, 'no complete answer in 50 ms'],
    ['a body that is too large', '/endless', { maxBytes: 5000 }, 'larger than 5000 bytes'],
  ])('refuses %s, without the path in the message', async (_, path, limits, message) => {
    const failure = await fetchJson(`${base}${path}?token=secret`, { schema, ...limits }).catch(
      (error: Error) => error,
    );
    expect(failure).toMatchObject({ name: 'OutboundError', message: expect.stringContaining(message) });
    expect(String(failure)).not.toContain('secret');
  });

  it('gives slow addresses four seconds in every process that loads the core', () => {
    CoreModule.forRoot({ name: 'spec' });
    expect(getDefaultAutoSelectFamilyAttemptTimeout()).toBe(4000);
  });
});
