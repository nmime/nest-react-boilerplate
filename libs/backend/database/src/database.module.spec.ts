import { setImmediate as nextTurn } from 'node:timers/promises';
import { Readable } from 'node:stream';
import { Internal } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { EntityManager, RequestContext } from '@mikro-orm/postgresql';
import { Controller, Module, Post } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseModule } from './database.module';
import { UnitOfWork } from './unit-of-work';

const seen: unknown[] = [];

@Internal()
@Controller()
class ProbeController {
  constructor(private readonly em: EntityManager) {}

  @Post('probe')
  async probe() {
    await nextTurn();
    const current = RequestContext.getEntityManager();
    seen.push(current);
    return { own: current !== undefined && this.em.getContext() === current };
  }
}

@Module({ imports: [DatabaseModule.forRoot({ entities: [] })], controllers: [ProbeController] })
class ProbeModule {}

describe('DatabaseModule', () => {
  let app: Awaited<ReturnType<typeof createTestApp>>;
  beforeAll(async () => {
    app = await createTestApp({ imports: [ProbeModule] });
  });
  afterAll(() => app.close());

  it('gives every request its own EntityManager, also when the body arrives in pieces', async () => {
    async function* pieces() {
      yield '{"a":';
      await nextTurn();
      yield '1}';
    }
    const send = () =>
      app.inject({
        method: 'POST',
        url: '/probe',
        headers: { 'content-type': 'application/json' },
        payload: Readable.from(pieces()),
      });
    const answers = await Promise.all([send(), send()]);
    expect(answers.map((answer) => answer.json<unknown>())).toEqual([{ own: true }, { own: true }]);
    expect(new Set(seen).size).toBe(2);
  });

  it('gives work outside a request the same, and nothing after it', async () => {
    const em = app.get(EntityManager);
    expect(() => em.getContext()).toThrow('global');
    const inside = await app.get(UnitOfWork).withContext(async () => em.getContext());
    expect(inside).not.toBe(em);
    expect(RequestContext.getEntityManager()).toBeUndefined();
  });
});
