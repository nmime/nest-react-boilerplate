import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { endpoint, type InputOf, type OutputOf, type RequestOf, type ServerResultOf } from './endpoint';
import { allEndpoints, meApi, notesApi } from './index';

describe('endpoint', () => {
  it('derives the status from the response schema', () => {
    const definition = { method: 'POST', path: '/api/things', access: 'user', summary: 'Thing' } as const;
    expect(endpoint(definition).status).toBe(204);
    expect(endpoint({ ...definition, response: z.string() }).status).toBe(200);
    expect(endpoint({ ...definition, status: 201, response: z.string() }).status).toBe(201);
  });
});

describe('endpoint types', () => {
  it('gives the server parsed values of the declared parts only', () => {
    expectTypeOf<InputOf<typeof notesApi.update>>().toEqualTypeOf<{
      params: { id: string };
      body: { title: string; body: string };
    }>();
    expectTypeOf<InputOf<typeof notesApi.list>['query']['limit']>().toEqualTypeOf<number>();
    expectTypeOf<InputOf<typeof meApi.get>>().toEqualTypeOf<Record<never, never>>();
  });

  it('lets the client leave out what is optional', () => {
    expectTypeOf<Record<never, never>>().toExtend<RequestOf<typeof notesApi.list>>();
    expectTypeOf<{ query: { search: string } }>().toExtend<RequestOf<typeof notesApi.list>>();
    expectTypeOf<{ body: { title: string } }>().toExtend<RequestOf<typeof notesApi.create>>();
    expectTypeOf<Record<never, never>>().not.toExtend<RequestOf<typeof notesApi.create>>();
    expectTypeOf<{ body: { title: string } }>().not.toExtend<RequestOf<typeof notesApi.update>>();
    expectTypeOf<Record<never, never>>().toExtend<RequestOf<typeof meApi.get>>();
  });

  it('accepts dates from handlers and gives strings to clients', () => {
    expectTypeOf<ServerResultOf<typeof notesApi.get>['createdAt']>().toEqualTypeOf<string | Date>();
    expectTypeOf<OutputOf<typeof notesApi.get>['createdAt']>().toEqualTypeOf<string>();
    expectTypeOf<OutputOf<typeof notesApi.list>['nextCursor']>().toEqualTypeOf<string | null>();
    expectTypeOf<OutputOf<typeof notesApi.remove>>().toEqualTypeOf<void>();
    expectTypeOf<ServerResultOf<typeof notesApi.remove>>().toEqualTypeOf<void>();
  });
});

describe('the endpoint list', () => {
  it('has no two endpoints on the same route', () => {
    const routes = allEndpoints.map(({ method, path }) => `${method} ${path.replace(/:\w+/g, ':')}`);
    expect(routes.filter((route, index) => routes.indexOf(route) !== index)).toEqual([]);
  });

  it.each(allEndpoints)('$method $path is well formed', ({ method, path, access, schemas }) => {
    expect(path).toMatch(/^\/api(\/([a-z\d]+(-[a-z\d]+)*|:[a-z][A-Za-z]*))+$/);
    const names = [...path.matchAll(/:(\w+)/g)].map(([, name]) => name);
    expect(Object.keys(schemas.params?.shape ?? {})).toEqual(names);
    expect(path.startsWith('/api/admin/')).toBe(access !== 'public' && access !== 'user');
    if (method === 'GET') expect(schemas.body).toBeUndefined();
  });
});
