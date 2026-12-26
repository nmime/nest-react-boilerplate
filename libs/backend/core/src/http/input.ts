import type { Endpoint, Problem } from '@app/contracts';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../errors';
import { localeOf } from './locale';

const parts = ['params', 'query', 'body'] as const;
const messages = { en: z.locales.en().localeError, ru: z.locales.ru().localeError };

/** Parses the declared parts of a request; collects the problems of all of them. */
export function parseInput(endpoint: Endpoint, request: FastifyRequest): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  const errors: NonNullable<Problem['errors']> = [];
  for (const part of parts) {
    const schema = endpoint.schemas[part];
    if (!schema) continue;
    // A client may leave out a part whose fields are all optional.
    const result = schema.safeParse(request[part] ?? {}, { error: messages[localeOf(request)] });
    if (result.success) input[part] = result.data;
    else errors.push(...result.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })));
  }
  if (errors.length > 0) throw new AppError('validation_failed', 422, { errors });
  return input;
}
