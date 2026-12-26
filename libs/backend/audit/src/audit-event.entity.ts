import { defineEntity, p } from '@mikro-orm/postgresql';

export type Snapshot = Record<string, unknown>;

/** Written once and never changed. `actorId` has no foreign key, so the record outlives the account. */
export const AuditEvent = defineEntity({
  name: 'AuditEvent',
  tableName: 'audit_events',
  properties: {
    id: p.uuid().primary(),
    actorId: p.uuid().nullable(),
    action: p.text(),
    targetType: p.text(),
    targetId: p.text(),
    reason: p.text().nullable(),
    before: p.json().$type<Snapshot>().nullable(),
    after: p.json().$type<Snapshot>().nullable(),
    requestId: p.text().nullable(),
    createdAt: p.datetime().defaultRaw('now()'),
  },
  indexes: [
    { properties: ['actorId', 'id'] },
    { properties: ['action', 'id'] },
    { properties: ['targetType', 'targetId', 'id'] },
    { properties: ['createdAt'] },
  ],
});

export const auditEntities = [AuditEvent];
