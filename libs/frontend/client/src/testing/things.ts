import { endpoint, page, pageQuery } from '@app/contracts';
import { z } from 'zod';

const thingSchema = z.object({ id: z.string(), title: z.string() });
export type Thing = z.output<typeof thingSchema>;

const base = { path: '/api/things', access: 'user', summary: 'Sample' } as const;
const one = { ...base, path: '/api/things/:id', params: z.object({ id: z.string() }) } as const;
const content = z.object({ title: z.string().trim().min(1).max(20), tag: z.string().optional() });

/** Endpoints that exist only for the specs of this library, so that they depend on no feature. */
export const thingsApi = {
  list: endpoint({
    ...base,
    method: 'GET',
    query: pageQuery.extend({ search: z.string().optional() }),
    response: page(thingSchema),
  }),
  get: endpoint({ ...one, method: 'GET', response: thingSchema }),
  create: endpoint({ ...base, method: 'POST', status: 201, body: content, response: thingSchema }),
  update: endpoint({ ...one, method: 'PUT', body: content, response: thingSchema }),
  remove: endpoint({ ...one, method: 'DELETE' }),
};
