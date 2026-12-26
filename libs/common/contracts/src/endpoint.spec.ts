import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { endpoint, type InputOf, type OutputOf, type RequestOf, type ServerResultOf } from './endpoint';
import { allEndpoints } from './index';
import { page, pageQuery } from './pagination';
import { isoDate, textSchema } from './fields';

const params = z.object({ id: z.uuid() });
const thingSchema = z.object({ id: z.uuid(), createdAt: isoDate });
const contentSchema = z.object({ title: textSchema(), body: textSchema().default('') });
const thing = <const Method extends 'GET' | 'POST' | 'PUT' | 'DELETE'>(method: Method) =>
  ({ method, path: '/api/things', access: 'user', summary: 'Thing' }) as const;
const thingsApi = {
  list: endpoint({
    ...thing('GET'),
    query: pageQuery.extend({ search: textSchema().optional() }),
    response: page(thingSchema),
  }),
  mine: endpoint({ ...thing('GET'), response: thingSchema }),
  create: endpoint({ ...thing('POST'), body: contentSchema, response: thingSchema }),
  update: endpoint({ ...thing('PUT'), params, body: contentSchema, response: thingSchema }),
  remove: endpoint({ ...thing('DELETE'), params }),
};

describe('endpoint', () => {
  it('derives the status from the response schema', () => {
    expect(thingsApi.remove.status).toBe(204);
    expect(thingsApi.mine.status).toBe(200);
    expect(endpoint({ ...thing('POST'), status: 201, response: z.string() }).status).toBe(201);
  });
});

describe('endpoint types', () => {
  it('gives the server parsed values of the declared parts only', () => {
    expectTypeOf<InputOf<typeof thingsApi.update>>().toEqualTypeOf<{
      params: { id: string };
      body: { title: string; body: string };
    }>();
    expectTypeOf<InputOf<typeof thingsApi.list>['query']['limit']>().toEqualTypeOf<number>();
    expectTypeOf<InputOf<typeof thingsApi.mine>>().toEqualTypeOf<Record<never, never>>();
  });

  it('lets the client leave out what is optional', () => {
    expectTypeOf<Record<never, never>>().toExtend<RequestOf<typeof thingsApi.list>>();
    expectTypeOf<{ query: { search: string } }>().toExtend<RequestOf<typeof thingsApi.list>>();
    expectTypeOf<{ body: { title: string } }>().toExtend<RequestOf<typeof thingsApi.create>>();
    expectTypeOf<Record<never, never>>().not.toExtend<RequestOf<typeof thingsApi.create>>();
    expectTypeOf<{ body: { title: string } }>().not.toExtend<RequestOf<typeof thingsApi.update>>();
    expectTypeOf<Record<never, never>>().toExtend<RequestOf<typeof thingsApi.mine>>();
  });

  it('accepts dates from handlers and gives strings to clients', () => {
    expectTypeOf<ServerResultOf<typeof thingsApi.mine>['createdAt']>().toEqualTypeOf<string | Date>();
    expectTypeOf<OutputOf<typeof thingsApi.mine>['createdAt']>().toEqualTypeOf<string>();
    expectTypeOf<OutputOf<typeof thingsApi.list>['nextCursor']>().toEqualTypeOf<string | null>();
    expectTypeOf<OutputOf<typeof thingsApi.remove>>().toEqualTypeOf<void>();
    expectTypeOf<ServerResultOf<typeof thingsApi.remove>>().toEqualTypeOf<void>();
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

  it.each(allEndpoints)('$method $path refuses text that the database cannot store', ({ schemas }) => {
    const { query, body } = schemas;
    for (const part of [query, body]) {
      if (!(part instanceof z.ZodObject)) continue;
      const fields: [string, z.core.$ZodType][] = Object.entries(part.shape);
      for (const [name, field] of fields) {
        for (const text of ['\0', '\ud800']) {
          const longEnough = `/${'a'.repeat(30)}${text}a`;
          expect(z.safeParse(field, longEnough).success, name).toBe(false);
        }
      }
    }
  });
});
