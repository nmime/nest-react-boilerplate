import { z } from 'zod';
import type { Endpoint } from './endpoint';
import { problemSchema } from './problem';

type JsonSchema = Record<string, unknown>;

export interface OpenApiDocument {
  openapi: '3.1.0';
  info: { title: string; version: string };
  paths: Record<string, Record<string, unknown>>;
  components: { schemas: Record<string, JsonSchema>; securitySchemes: Record<string, unknown> };
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): JsonSchema {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { io, target: 'draft-2020-12' });
  return rest;
}

function parameters(schema: z.ZodObject, location: 'path' | 'query') {
  const { properties = {}, required } = jsonSchema(schema, 'input');
  const requiredNames = Array.isArray(required) ? required : [];
  return Object.entries(properties as Record<string, JsonSchema>).map(([name, property]) => ({
    name,
    in: location,
    required: location === 'path' || requiredNames.includes(name),
    schema: property,
  }));
}

const jsonContent = (schema: JsonSchema) => ({ 'application/json': { schema } });

function operation({ method, path, access, summary, status, schemas }: Endpoint) {
  const segments = path.split('/').slice(2);
  return {
    operationId: `${method.toLowerCase()}${segments.map((segment) => `_${segment.replace(/\W+/g, '')}`).join('')}`,
    tags: [segments[0] === 'admin' ? `admin ${segments[1]}` : segments[0]],
    summary,
    ...(access === 'public' ? {} : { security: [{ session: [] }] }),
    ...(access === 'public' || access === 'user' ? {} : { description: `Requires the permission \`${access}\`.` }),
    parameters: [
      ...(schemas.params ? parameters(schemas.params, 'path') : []),
      ...(schemas.query ? parameters(schemas.query, 'query') : []),
    ],
    ...(schemas.body
      ? { requestBody: { required: true, content: jsonContent(jsonSchema(schemas.body, 'input')) } }
      : {}),
    responses: {
      [status]: {
        description: 'Success',
        ...(schemas.response ? { content: jsonContent(jsonSchema(schemas.response, 'output')) } : {}),
      },
      default: {
        description: 'Problem',
        content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problem' } } },
      },
    },
  };
}

/** Builds the OpenAPI 3.1 document of the given endpoints. */
export function buildOpenApi(
  endpoints: readonly Endpoint[],
  info: { title: string; version: string },
  /** Over plain http, that is in development, it is just `session`. */
  sessionCookie = '__Host-session',
): OpenApiDocument {
  const paths: OpenApiDocument['paths'] = {};
  for (const item of endpoints) {
    const path = item.path.replace(/:(\w+)/g, '{$1}');
    paths[path] = { ...paths[path], [item.method.toLowerCase()]: operation(item) };
  }
  return {
    openapi: '3.1.0',
    info: { title: info.title, version: info.version },
    paths,
    components: {
      schemas: { Problem: jsonSchema(problemSchema, 'output') },
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: sessionCookie } },
    },
  };
}
