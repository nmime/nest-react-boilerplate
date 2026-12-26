import { broadcastChannelSchema, idSchema } from '@app/contracts';
import { defineJob } from '@app/jobs';
import { z } from 'zod';

/** Walks through all accounts in one run; after an interruption the next run goes on where this one stopped. */
export const fanOutJob = defineJob({
  name: 'broadcasts.fan-out',
  schema: z.object({ broadcastId: idSchema }),
  timeoutMs: 10 * 60_000,
  bulk: true,
});

export const deliverJob = defineJob({
  name: 'broadcasts.deliver',
  schema: z.object({
    broadcastId: idSchema,
    userId: idSchema,
    channel: broadcastChannelSchema,
    /** Written together with the counter of the broadcast, so that a repeated run does not count twice. */
    outcome: z.enum(['delivered', 'failed']).optional(),
  }),
  timeoutMs: 60_000,
  bulk: true,
});
export type Delivery = z.output<typeof deliverJob.schema>;

export const deliveryKey = ({ broadcastId, userId, channel }: Delivery) => `${broadcastId}:${userId}:${channel}`;
