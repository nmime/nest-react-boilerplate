import { newId } from '@app/database';
import { expect, it, vi } from 'vitest';
import { DeliveryHandler } from './delivery.handler';

it('counts a delivery as failed when its job is given up, unless the message has arrived', async () => {
  const run = vi.fn(async () => undefined);
  const handler = new DeliveryHandler({} as never, { run } as never, {} as never);
  const delivery = { broadcastId: newId(), userId: newId(), channel: 'email' } as const;
  await handler.onDead({ ...delivery, outcome: 'delivered' });
  expect(run).not.toHaveBeenCalled();
  await handler.onDead(delivery);
  expect(run).toHaveBeenCalledOnce();
});
