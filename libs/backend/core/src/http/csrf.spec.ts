import { endpoint } from '@app/contracts';
import { Controller } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../testing';
import { Route } from './route';

const path = '/api/things';
const change = endpoint({ method: 'POST', path, access: 'public', summary: 'Change' });
const read = endpoint({ method: 'GET', path, access: 'public', summary: 'Read' });

@Controller()
class ThingsController {
  @Route(change)
  change() {}
  @Route(read)
  read() {}
}

describe('CSRF protection', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    const env = { CORS_ORIGINS: 'https://partner.example' };
    app = await createTestApp({ controllers: [ThingsController] }, { env });
  });
  afterAll(() => app.close());

  it.each([
    ['our own page', 'POST', { 'sec-fetch-site': 'same-origin', origin: 'https://app.example' }, 204],
    ['a typed address', 'POST', { 'sec-fetch-site': 'none' }, 204],
    ['a program', 'POST', {}, 204],
    ['an older browser on our page', 'POST', { origin: 'https://app.example' }, 204],
    ['an allowed origin', 'POST', { 'sec-fetch-site': 'cross-site', origin: 'https://partner.example' }, 204],
    ['another site', 'POST', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, 403],
    ['a sibling subdomain', 'POST', { 'sec-fetch-site': 'same-site', origin: 'https://blog.app.example' }, 403],
    ['another site in an older browser', 'POST', { origin: 'https://evil.example' }, 403],
    ['a sandboxed frame', 'POST', { origin: 'null' }, 403],
    ['another site without an origin', 'POST', { 'sec-fetch-site': 'cross-site' }, 403],
    ['another site that only reads', 'GET', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }, 204],
  ] as const)('%s: %s answers as expected', async (_, method, headers, status) => {
    const answer = await app.inject({ method, url: path, headers: { host: 'app.example', cookie: 'a=b', ...headers } });
    expect(answer.statusCode).toBe(status);
    if (status === 403) expect(answer.json().code).toBe('csrf_rejected');
  });
});
