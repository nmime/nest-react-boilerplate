import { permissionsOf, type Role } from '@app/contracts';
import { requestContext } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { DatabaseModule, newId, sql } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuditModule } from './audit.module';
import { auditEntities } from './audit-event.entity';
import { type AuditEntry, AuditLog } from './audit-log';

describe('audit log', () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;
  let role: Role = 'support';

  beforeAll(async () => {
    database = await createTestDatabase({ entities: auditEntities });
    app = await createTestApp(
      { imports: [DatabaseModule.forRoot({ entities: auditEntities }), AuditModule] },
      {
        principal: () => ({
          userId: newId(),
          sessionId: newId(),
          roles: [role],
          permissions: permissionsOf([role]),
          locale: 'en',
        }),
      },
    );
  });
  afterEach(async () => {
    role = 'support';
    await database.clear();
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  const entry: AuditEntry = { actorId: null, action: 'note.removed', targetType: 'note', targetId: 'n1' };
  const record = (changes: Partial<AuditEntry> = {}) =>
    database.em().transactional((em) => app.get(AuditLog).record(em, { ...entry, ...changes }));
  const list = (query = {}) => app.inject({ url: '/api/admin/audit-events', query });
  const targets = async (query: Record<string, string>) =>
    (await list(query)).json().items.map(({ targetId }: { targetId: string }) => targetId);

  it('has the table the entity describes', async () => {
    expect(await database.schemaDiff()).toBe('');
  });

  it('exists only together with the change', async () => {
    const failed = database.em().transactional(async (em) => {
      await app.get(AuditLog).record(em, entry);
      throw new Error('undo');
    });
    await expect(failed).rejects.toThrow('undo');
    await expect(app.get(AuditLog).record(database.em(), entry)).rejects.toThrow('transaction');
    expect(await targets({})).toEqual([]);
  });

  it('shows who changed what, and keeps the event when the account is gone', async () => {
    const actorId = newId();
    await sql(
      database.em(),
      `insert into users (id, email, display_name, locale, roles) values (?, 'ann@example.com', 'Ann', 'en', array['admin'])`,
      [actorId],
    );
    const change = { reason: 'spam', before: { status: 'active' }, after: { status: 'blocked', tags: ['a'] } };
    await requestContext.run({ requestId: 'request-1' }, () => record({ actorId, ...change }));
    const event = { ...entry, ...change, requestId: 'request-1', createdAt: expect.stringMatching(/Z$/) };

    const { actorId: _, ...shown } = event;
    const answer = await list();
    expect(answer.json().items).toEqual([
      { ...shown, id: expect.any(String), actor: { id: actorId, displayName: 'Ann', email: 'ann@example.com' } },
    ]);
    await sql(database.em(), 'delete from users');
    expect((await list()).json().items).toMatchObject([{ actor: { id: actorId, displayName: null, email: null } }]);
  });

  it('filters and pages, newest first', async () => {
    const actorId = newId();
    await record({ targetId: 'a', actorId });
    await record({ targetId: 'b', action: 'note.made' });
    await record({ targetId: 'c', targetType: 'user' });

    const first = (await list({ limit: '2' })).json();
    expect(first.items.map(({ targetId }: { targetId: string }) => targetId)).toEqual(['c', 'b']);
    expect(await targets({ limit: '2', cursor: first.nextCursor })).toEqual(['a']);
    expect(await targets({ actorId })).toEqual(['a']);
    expect(await targets({ action: 'note.made' })).toEqual(['b']);
    expect(await targets({ targetType: 'user', targetId: 'c' })).toEqual(['c']);
    expect(await targets({ from: '2020-01-01T00:00:00Z' })).toEqual(['c', 'b', 'a']);
    expect(await targets({ to: '2020-01-01T00:00:00Z' })).toEqual([]);
  });

  it('is closed to accounts without the permission', async () => {
    role = 'user';
    expect((await list()).statusCode).toBe(403);
  });
});
