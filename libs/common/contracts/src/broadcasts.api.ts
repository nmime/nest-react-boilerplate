import { z } from 'zod';
import { endpoint } from './endpoint';
import { idSchema, isoDate, localeSchema, textSchema } from './fields';
import { page, pageQuery } from './pagination';

export const broadcastStatuses = ['draft', 'sending', 'sent', 'canceled'] as const;
export const broadcastStatusSchema = z.enum(broadcastStatuses);
export type BroadcastStatus = z.output<typeof broadcastStatusSchema>;

export const broadcastChannels = ['email', 'telegram'] as const;
export const broadcastChannelSchema = z.enum(broadcastChannels);
export type BroadcastChannel = z.output<typeof broadcastChannelSchema>;

/** What an administrator writes. Title and text together fit into one Telegram message. */
export const broadcastContentSchema = z.object({
  title: textSchema().trim().min(1).max(120),
  body: textSchema().trim().min(1).max(3500).describe('Plain text; line breaks are kept'),
  channels: z
    .array(broadcastChannelSchema)
    .min(1)
    .transform((channels) => [...new Set(channels)]),
  audience: z.object({ locale: localeSchema.nullable().describe('Only accounts with this language; null = everyone') }),
});

export const broadcastSchema = z.object({
  id: idSchema,
  title: z.string(),
  body: z.string(),
  channels: z.array(broadcastChannelSchema),
  audience: z.object({ locale: localeSchema.nullable() }),
  status: broadcastStatusSchema,
  /** Deliveries, one per account and channel; `total` grows until the fan-out is done. */
  deliveries: z.object({ total: z.number().int(), delivered: z.number().int(), failed: z.number().int() }),
  createdBy: idSchema.nullable(),
  createdAt: isoDate,
  startedAt: isoDate.nullable(),
  finishedAt: isoDate.nullable(),
});
export type Broadcast = z.output<typeof broadcastSchema>;

const broadcastParams = z.object({ id: idSchema });

export const broadcastsApi = {
  list: endpoint({
    method: 'GET',
    path: '/api/admin/broadcasts',
    access: 'broadcasts:read',
    summary: 'Broadcasts, newest first',
    query: pageQuery.extend({ status: broadcastStatusSchema.optional() }),
    response: page(broadcastSchema),
  }),
  get: endpoint({
    method: 'GET',
    path: '/api/admin/broadcasts/:id',
    access: 'broadcasts:read',
    summary: 'One broadcast with its delivery counts',
    params: broadcastParams,
    response: broadcastSchema,
  }),
  create: endpoint({
    method: 'POST',
    path: '/api/admin/broadcasts',
    access: 'broadcasts:write',
    status: 201,
    summary: 'Create a draft',
    body: broadcastContentSchema,
    response: broadcastSchema,
  }),
  update: endpoint({
    method: 'PUT',
    path: '/api/admin/broadcasts/:id',
    access: 'broadcasts:write',
    summary: 'Replace the content of a draft',
    params: broadcastParams,
    body: broadcastContentSchema,
    response: broadcastSchema,
  }),
  send: endpoint({
    method: 'POST',
    path: '/api/admin/broadcasts/:id/send',
    access: 'broadcasts:write',
    summary: 'Start sending a draft',
    params: broadcastParams,
    response: broadcastSchema,
  }),
  cancel: endpoint({
    method: 'POST',
    path: '/api/admin/broadcasts/:id/cancel',
    access: 'broadcasts:write',
    summary: 'Stop a broadcast; messages already handed over still arrive',
    params: broadcastParams,
    response: broadcastSchema,
  }),
  remove: endpoint({
    method: 'DELETE',
    path: '/api/admin/broadcasts/:id',
    access: 'broadcasts:write',
    summary: 'Delete a draft',
    params: broadcastParams,
  }),
};
