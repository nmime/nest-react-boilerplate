import { expect, it } from 'vitest';
import { z } from 'zod';
import { endpoint } from './endpoint';
import { isoDate } from './fields';
import { allEndpoints } from './index';
import { buildOpenApi } from './openapi';
import { pageQuery } from './pagination';

const document = buildOpenApi(allEndpoints, { title: 'Test', version: '1' });

it('describes every endpoint under a unique operation id', () => {
  const operations = Object.values(document.paths).flatMap((path) => Object.values(path));
  expect(operations).toHaveLength(allEndpoints.length);
  const ids = operations.map((operation) => (operation as { operationId: string }).operationId);
  expect(new Set(ids).size).toBe(ids.length);
});

it('describes parameters, bodies, answers and access', () => {
  const summary = 'Thing';
  const things = [
    endpoint({
      method: 'PUT',
      path: '/api/things/:id',
      access: 'user',
      summary,
      params: z.object({ id: z.uuid() }),
      body: z.object({ title: z.string(), body: z.string().default('') }),
      response: z.object({ createdAt: isoDate }),
    }),
    endpoint({ method: 'GET', path: '/api/things', access: 'public', summary, query: pageQuery }),
    endpoint({ method: 'GET', path: '/api/admin/things', access: 'users:read', summary }),
  ];
  const { paths, components } = buildOpenApi(things, { title: 'Things', version: '1' }, 'session');
  expect(components.securitySchemes).toEqual({ session: { type: 'apiKey', in: 'cookie', name: 'session' } });
  expect(paths['/api/things/{id}']?.['put']).toMatchObject({
    operationId: 'put_things_id',
    tags: ['things'],
    security: [{ session: [] }],
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    requestBody: { content: { 'application/json': { schema: { required: ['title'] } } } },
    responses: {
      200: { content: { 'application/json': { schema: { properties: { createdAt: { format: 'date-time' } } } } } },
      default: { content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } },
    },
  });
  expect(paths['/api/things']?.['get']).toMatchObject({
    parameters: [
      { name: 'cursor', in: 'query', required: false },
      { name: 'limit', in: 'query', required: false },
    ],
  });
  expect(paths['/api/things']?.['get']).not.toHaveProperty('security');
  expect(paths['/api/admin/things']?.['get']).toMatchObject({
    tags: ['admin things'],
    description: 'Requires the permission `users:read`.',
  });
});
