import type { BroadcastChannel, BroadcastStatus } from '@app/contracts';
import { User } from '@app/auth';
import { timestamps } from '@app/database';
import type { Locale } from '@app/i18n';
import { defineEntity, type InferEntity, p } from '@mikro-orm/postgresql';

export const Broadcast = defineEntity({
  name: 'Broadcast',
  tableName: 'broadcasts',
  properties: {
    id: p.uuid().primary(),
    title: p.text(),
    body: p.text(),
    channels: p.array().columnType('text[]').$type<BroadcastChannel[]>(),
    /** Null = everyone. */
    audienceLocale: p.text().$type<Locale>().nullable(),
    status: p.text().$type<BroadcastStatus>().default('draft'),
    /** Deliveries created so far. */
    total: p.integer().default(0),
    delivered: p.integer().default(0),
    failed: p.integer().default(0),
    /** The last account the fan-out has handled, or `endOfUsers`. */
    fanOutCursor: p.uuid().nullable(),
    createdBy: p.manyToOne(User).mapToPk().joinColumn('created_by').deleteRule('set null').nullable(),
    ...timestamps,
    startedAt: p.datetime().nullable(),
    finishedAt: p.datetime().nullable(),
  },
});
export type Broadcast = InferEntity<typeof Broadcast>;

export const broadcastsEntities = [Broadcast];

/** Greater than every id: nobody comes after it. */
export const endOfUsers = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

/** Call it with the row locked, after every change of a counter or of the cursor. */
export function finishWhenSettled(broadcast: Broadcast): void {
  const { status, fanOutCursor, total, delivered, failed } = broadcast;
  if (status !== 'sending' || fanOutCursor !== endOfUsers || delivered + failed < total) return;
  broadcast.status = 'sent';
  broadcast.finishedAt = new Date();
}
