import { requestContext } from '@app/core';
import { newId, requireTransaction } from '@app/database';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { AuditEvent, type Snapshot } from './audit-event.entity';

export interface AuditEntry {
  /** Null when the system itself acted. */
  actorId: string | null;
  /** `<subject>.<verb in the past>`, for example `user.blocked`. */
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  /** Only the fields that changed. Never passwords, tokens or their hashes: administrators read this. */
  before?: Snapshot;
  after?: Snapshot;
}

@Injectable()
export class AuditLog {
  /** Writes the event in the caller's transaction, so a change and its record exist together or not at all. */
  async record(em: EntityManager, entry: AuditEntry): Promise<void> {
    requireTransaction(em, 'AuditLog.record');
    await em.insert(AuditEvent, { id: newId(), ...entry, requestId: requestContext.current()?.requestId });
  }
}
