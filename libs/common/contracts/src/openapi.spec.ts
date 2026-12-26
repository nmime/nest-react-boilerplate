import { expect, it } from 'vitest';
import { allEndpoints } from './index';
import { buildOpenApi } from './openapi';

const document = buildOpenApi(allEndpoints, { title: 'Test', version: '1' });

it('describes every endpoint under a unique operation id', () => {
  const operations = Object.values(document.paths).flatMap((path) => Object.values(path));
  expect(operations).toHaveLength(allEndpoints.length);
  const ids = operations.map((operation) => (operation as { operationId: string }).operationId);
  expect(new Set(ids).size).toBe(ids.length);
});

it('describes parameters, bodies, answers and access', () => {
  expect(document.paths['/api/notes/{id}']?.['put']).toMatchObject({
    operationId: 'put_notes_id',
    tags: ['notes'],
    security: [{ session: [] }],
    parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
    requestBody: { content: { 'application/json': { schema: { required: ['title'] } } } },
    responses: {
      200: { content: { 'application/json': { schema: { properties: { createdAt: { format: 'date-time' } } } } } },
      default: { content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } } },
    },
  });
  expect(document.paths['/api/notes']?.['get']).toMatchObject({
    parameters: [
      { name: 'cursor', in: 'query', required: false },
      { name: 'limit', in: 'query', required: false },
      { name: 'search', in: 'query', required: false },
    ],
  });
  expect(document.paths['/api/auth/login']?.['post']).not.toHaveProperty('security');
  expect(document.paths['/api/admin/users']?.['get']).toMatchObject({
    tags: ['admin users'],
    description: 'Requires the permission `users:read`.',
  });
});
