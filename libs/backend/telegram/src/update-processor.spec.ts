import { expect, it, vi } from 'vitest';
import { createBotFixture, person } from './testing/bot-fixture';

it('handles an update once', async () => {
  const { processor, message, telegram } = createBotFixture();
  const update = message('/help');
  await processor.accept(update);
  await processor.accept(update);
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
});

it('leaves an update to Telegram until somebody has handled it', async () => {
  const { processor, message, telegram, redis } = createBotFixture();
  const update = message('/help');
  // Another process took it, or this one did and died.
  const mark = `telegram:update:42:${update.update_id}`;
  redis.state.values.set(mark, 'claimed');
  await expect(processor.accept(update)).rejects.toMatchObject({ status: 503 });
  expect(telegram.callsOf('sendMessage')).toHaveLength(0);

  redis.state.values.delete(mark);
  const claim = vi.spyOn(redis.asRedis, 'setIfAbsent');
  const remember = vi.spyOn(redis.asRedis, 'set');
  await processor.accept(update);
  expect(claim).toHaveBeenCalledWith(mark, 'claimed', 60_000);
  expect(remember).toHaveBeenCalledExactlyOnceWith(mark, 'handled', 2 * 86_400_000);
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
});

it('confirms a handled update also when it cannot remember it', async () => {
  const { processor, message, telegram, redis } = createBotFixture();
  vi.spyOn(redis.asRedis, 'set').mockRejectedValue(new Error('Redis is away'));
  await processor.accept(message('/help'));
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
});

it('does not take an update it cannot remember, or before Telegram told it who it is', async () => {
  const { processor, message, telegram, redis } = createBotFixture();
  const update = message('/help');
  telegram.refuse['getMe'] = { error_code: 401, description: 'Unauthorized' };
  await expect(processor.accept(update)).rejects.toMatchObject({ status: 503 });
  delete telegram.refuse['getMe'];
  redis.state.failing = true;
  await expect(processor.accept(update)).rejects.toThrow('Redis is away');
  expect(telegram.callsOf('sendMessage')).toHaveLength(0);

  redis.state.failing = false;
  await processor.accept(update);
  expect(telegram.callsOf('sendMessage')).toHaveLength(1);
});

it('keeps the order within a chat, lets other chats pass, and drains on shutdown', async () => {
  const { accounts, processor, message, telegram } = createBotFixture();
  const { promise: gate, resolve: open } = Promise.withResolvers<void>();
  accounts.localeOf = async (id) => {
    if (id === person.id) await gate;
    return null;
  };
  void processor.accept(message('/start'));
  void processor.accept(message('/help'));
  await processor.accept(message('hello', { from: { ...person, id: 8 } }));
  expect(telegram.callsOf('sendMessage').map((call) => call['chat_id'])).toEqual([8]);

  let drained = false;
  const shutdown = processor.beforeApplicationShutdown().then(() => (drained = true));
  await vi.waitFor(() => expect(telegram.callsOf('getMe')).toHaveLength(1));
  expect(drained).toBe(false);
  open();
  await shutdown;
  const [, first, second] = telegram.callsOf('sendMessage').map((call) => String(call['text']));
  expect(first).toContain('Welcome');
  expect(second).toContain('/language');
});
