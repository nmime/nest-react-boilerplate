import { type AddressInfo, createServer, type Socket } from 'node:net';
import { MikroORM } from '@mikro-orm/postgresql';
import { expect, it, onTestFinished, vi } from 'vitest';
import { JobStore } from './job-store';

const loginAccepted = Buffer.from('R\0\0\0\x08\0\0\0\0Z\0\0\0\x05I', 'latin1');

/** A database that lets everybody in and then falls silent, like a host that vanished. */
async function silentDatabase() {
  const connections: Socket[] = [];
  const server = createServer((socket) => {
    connections.push(socket);
    socket.on('error', () => undefined).once('data', () => socket.write(loginAccepted));
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const orm = await MikroORM.init({
    clientUrl: `postgresql://app:app@127.0.0.1:${port}/app`,
    entities: [],
    discovery: { warnWhenNoEntities: false },
    ensureDatabase: false,
    pool: { max: 2 },
  });
  onTestFinished(async () => {
    connections.forEach((socket) => socket.destroy());
    await orm.close(true);
    server.close();
  });
  return { connections, store: new JobStore(orm.em) };
}

it('stops waiting for a database that vanished and does not use that connection again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const deadline = AbortSignal.timeout.bind(AbortSignal);
  const limit = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => deadline(100));
  const { connections, store } = await silentDatabase();

  await expect(store.claim(['test.work'], false, 1)).rejects.toThrow('timeout');
  await expect(store.claim(['test.work'], false, 1)).rejects.toThrow('timeout');
  expect(connections).toHaveLength(2);

  // The pool is full of waiting queries now. Once the system reports the broken connections, there is room again.
  connections.forEach((socket) => socket.destroy());
  await vi.waitFor(async () => {
    await store.claim(['test.work'], false, 1).catch(() => undefined);
    expect(connections).toHaveLength(3);
  });
  expect(limit).toHaveBeenCalledWith(35_000);
});
