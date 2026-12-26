import { auditApi, type InputOf } from '@app/contracts';
import { Input, Route } from '@app/core';
import { idFromCursor, pageById, sql } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Controller } from '@nestjs/common';
import type { Snapshot } from './audit-event.entity';

interface Row {
  id: string;
  actorId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  before: Snapshot | null;
  after: Snapshot | null;
  requestId: string | null;
  createdAt: string;
}

@Controller()
export class AuditController {
  constructor(private readonly em: EntityManager) {}

  /** Reads the `users` table of @app/auth, which sits above this lib: a name for the actor is all it needs. */
  @Route(auditApi.list)
  async list(@Input() { query }: InputOf<typeof auditApi.list>) {
    const { limit, ...given } = query;
    const conditions = Object.entries({
      'e.id < ?': idFromCursor(given.cursor),
      'e.actor_id = ?': given.actorId,
      'e.action = ?': given.action,
      'e.target_type = ?': given.targetType,
      'e.target_id = ?': given.targetId,
      'e.created_at >= ?': given.from,
      'e.created_at < ?': given.to,
    }).filter(([, value]) => value);
    const rows = await sql<Row>(
      this.em,
      `select e.id, e.actor_id as "actorId", u.display_name as "actorName", u.email as "actorEmail", e.action,
              e.target_type as "targetType", e.target_id as "targetId", e.reason, e.before, e.after,
              e.request_id as "requestId", e.created_at as "createdAt"
       from audit_events e left join users u on u.id = e.actor_id
       where ${['true', ...conditions.map(([condition]) => condition)].join(' and ')}
       order by e.id desc limit ?`,
      [...conditions.map(([, value]) => value), limit + 1],
    );
    return pageById(rows, limit, toView);
  }
}

const toView = ({ actorId, actorName, actorEmail, createdAt, ...event }: Row) => ({
  ...event,
  actor: actorId === null ? null : { id: actorId, displayName: actorName, email: actorEmail },
  createdAt: new Date(createdAt),
});
