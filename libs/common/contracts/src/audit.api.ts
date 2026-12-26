import { z } from 'zod';
import { endpoint } from './endpoint';
import { idSchema, isoDate, textSchema } from './fields';
import { page, pageQuery } from './pagination';

const snapshotSchema = z.record(z.string(), z.unknown());

export const auditEventSchema = z.object({
  id: idSchema,
  /** Null when the system itself acted. */
  actor: z.object({ id: idSchema, displayName: z.string().nullable(), email: z.string().nullable() }).nullable(),
  /** `<subject>.<verb>`, for example `user.blocked`. */
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  reason: z.string().nullable(),
  before: snapshotSchema.nullable(),
  after: snapshotSchema.nullable(),
  requestId: z.string().nullable(),
  createdAt: isoDate,
});
export type AuditEvent = z.output<typeof auditEventSchema>;

export const auditApi = {
  list: endpoint({
    method: 'GET',
    path: '/api/admin/audit-events',
    access: 'audit:read',
    summary: 'Recorded changes, newest first; every filter is an exact match',
    query: pageQuery.extend({
      actorId: idSchema.optional(),
      action: textSchema().trim().max(100).optional(),
      targetType: textSchema().trim().max(100).optional(),
      targetId: textSchema().trim().max(100).optional(),
      from: z.iso.datetime({ offset: true }).optional(),
      to: z.iso.datetime({ offset: true }).optional(),
    }),
    response: page(auditEventSchema),
  }),
};
