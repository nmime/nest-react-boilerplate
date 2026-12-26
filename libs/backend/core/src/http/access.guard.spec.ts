import { endpoint, permissionsOf, type Role } from '@app/contracts';
import { Controller, Get, Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { CurrentUser, MaybeUser, type Principal } from '../principal';
import { requestContext } from '../request-context';
import { createTestApp } from '../testing';
import { Internal, Route } from './route';

const response = z.object({ userId: z.string().nullable(), contextUserId: z.string().optional() });
const get = (path: string, access: 'public' | 'user' | 'users:read') =>
  endpoint({ method: 'GET', path: `/api/${path}`, access, summary: path, response });
const api = {
  open: get('open', 'public'),
  greeting: get('greeting', 'public'),
  own: get('own', 'user'),
  users: get('users', 'users:read'),
};
const result = (user: Principal | null) => ({
  userId: user?.userId ?? null,
  contextUserId: requestContext.current()?.userId,
});

@Controller()
class AccessController {
  @Route(api.open)
  open() {
    return result(null);
  }
  @Route(api.greeting)
  greeting(@MaybeUser() user: Principal | null) {
    return result(user);
  }
  @Route(api.own)
  own(@CurrentUser() user: Principal) {
    return result(user);
  }
  @Route(api.users)
  users(@CurrentUser() user: Principal) {
    return result(user);
  }
  @Get('api/forgotten')
  forgotten() {
    return 'secret';
  }
}

@Internal()
@Controller('hooks')
class HooksController {
  @Get()
  hook() {
    return 'ok';
  }
}

const principal = vi.fn((request: FastifyRequest): Principal | null => {
  const role = request.headers['x-role'];
  if (role === 'broken') throw new Error('database is down');
  if (typeof role !== 'string') return null;
  const roles = [role as Role];
  return { userId: `${role}-1`, sessionId: 's', roles, permissions: permissionsOf(roles), locale: 'ru' };
});

describe('AccessGuard', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp({ controllers: [AccessController, HooksController] }, { principal });
  });
  afterAll(() => app.close());
  const call = (url: string, role?: string) => app.inject({ url, headers: role ? { 'x-role': role } : {} });

  it.each([
    ['/api/open', undefined, 200],
    ['/api/own', undefined, 401],
    ['/api/own', 'user', 200],
    ['/api/users', undefined, 401],
    ['/api/users', 'user', 403],
    ['/api/users', 'support', 200],
    ['/hooks', undefined, 200],
  ])('%s as %s answers %i', async (url, role, status) => {
    expect((await call(url, role)).statusCode).toBe(status);
  });

  it('hands out the principal and puts the user into the request context', async () => {
    expect((await call('/api/own', 'user')).json()).toEqual({ userId: 'user-1', contextUserId: 'user-1' });
    expect((await call('/api/greeting', 'user')).json()).toEqual({ userId: 'user-1', contextUserId: 'user-1' });
    expect((await call('/api/greeting')).json()).toEqual({ userId: null });
  });

  it('looks up the session only for handlers that need it', async () => {
    principal.mockClear();
    await call('/api/open', 'user');
    expect(principal).not.toHaveBeenCalled();
  });

  it('answers in the language of the account', async () => {
    expect((await call('/api/users', 'user')).json()).toMatchObject({ code: 'forbidden', title: 'Нет доступа' });
  });

  it('refuses a route that declares no access', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    expect((await call('/api/forgotten', 'owner')).statusCode).toBe(403);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('AccessController.forgotten'));
  });

  it('reports a failed session lookup as an error, not as signed out', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    expect((await call('/api/own', 'broken')).statusCode).toBe(500);
  });
});
