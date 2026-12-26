import { authEntities, User } from '@app/auth';
import type { Principal } from '@app/core';
import { createTestApp } from '@app/core/testing';
import { DatabaseModule, newId } from '@app/database';
import { createTestDatabase, type TestDatabase } from '@app/database/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notesEntities } from './note.entity';
import { NotesModule } from './notes.module';

const entities = [...authEntities, ...notesEntities];

describe('notes', () => {
  let database: TestDatabase;
  let app: Awaited<ReturnType<typeof createTestApp>>;
  /** Who sends the requests. */
  let user: Principal;

  beforeAll(async () => {
    database = await createTestDatabase({ entities });
    app = await createTestApp(
      { imports: [DatabaseModule.forRoot({ entities }), NotesModule] },
      { principal: () => user },
    );
  });
  beforeEach(async () => {
    await database.clear();
    user = await newUser();
  });
  afterAll(async () => {
    await app?.close();
    await database?.close();
  });

  const newUser = async (): Promise<Principal> => {
    const userId = newId();
    await database.em().insert(User, { id: userId, displayName: 'Ann', locale: 'en', roles: ['user'] });
    return { userId, sessionId: newId(), roles: ['user'], permissions: new Set(), locale: 'en' };
  };
  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', path = '', payload?: object) =>
    app.inject({ method, url: `/api/notes${path}`, payload });
  const write = async (title: string, body?: string) => (await send('POST', '', { title, body })).json();
  const titles = async (query: Record<string, string>) => {
    const { items } = (await app.inject({ url: '/api/notes', query })).json();
    return items.map(({ title }: { title: string }) => title);
  };

  it('has the table the entity describes', async () => {
    expect(await database.schemaDiff()).toBe('');
  });

  it('creates, reads, replaces and deletes a note', async () => {
    const created = await send('POST', '', { title: ' Milk ', body: 'Two litres' });
    expect(created.statusCode).toBe(201);
    const note = created.json();
    expect(note).toEqual({
      id: expect.any(String),
      title: 'Milk',
      body: 'Two litres',
      createdAt: expect.stringMatching(/Z$/),
      updatedAt: expect.stringMatching(/Z$/),
    });
    expect((await send('GET', `/${note.id}`)).json()).toEqual(note);

    const replaced = await send('PUT', `/${note.id}`, { title: 'Bread' });
    expect(replaced.json()).toMatchObject({ id: note.id, title: 'Bread', body: '', createdAt: note.createdAt });
    expect((await send('GET', `/${note.id}`)).json()).toEqual(replaced.json());

    expect((await send('DELETE', `/${note.id}`)).statusCode).toBe(204);
    expect((await send('GET', `/${note.id}`)).statusCode).toBe(404);
    expect((await send('DELETE', `/${note.id}`)).statusCode).toBe(404);
  });

  it('refuses a note without a title', async () => {
    const answer = await send('POST', '', { title: '  ' });
    expect(answer.statusCode).toBe(422);
    expect(answer.json().errors).toMatchObject([{ path: 'title' }]);
  });

  it('lists newest first, page by page', async () => {
    for (const title of ['a', 'b', 'c']) await write(title);
    const first = (await send('GET', '?limit=2')).json();
    expect(first.items.map(({ title }: { title: string }) => title)).toEqual(['c', 'b']);
    const last = (await send('GET', `?limit=2&cursor=${first.nextCursor}`)).json();
    expect(last).toMatchObject({ items: [{ title: 'a' }], nextCursor: null });
  });

  it('searches the title and the text for exactly what was typed', async () => {
    await write('Discount 50%', 'snake_case');
    await write('Plan 500', 'snakeXcase \\ ДОМ');
    expect(await titles({ search: 'PLAN' })).toEqual(['Plan 500']);
    expect(await titles({ search: '50%' })).toEqual(['Discount 50%']);
    expect(await titles({ search: 'snake_' })).toEqual(['Discount 50%']);
    expect(await titles({ search: '\\' })).toEqual(['Plan 500']);
    expect(await titles({ search: 'дом' })).toEqual(['Plan 500']);
    expect(await titles({ search: '' })).toEqual(['Plan 500', 'Discount 50%']);
  });

  it('keeps notes of other people out of reach', async () => {
    const { id } = await write('Mine');
    const owner = user;
    user = await newUser();
    expect(await titles({})).toEqual([]);
    const answers = [
      await send('GET', `/${id}`),
      await send('PUT', `/${id}`, { title: 'Yours' }),
      await send('DELETE', `/${id}`),
    ];
    expect(answers.map(({ statusCode }) => statusCode)).toEqual([404, 404, 404]);
    user = owner;
    expect(await titles({})).toEqual(['Mine']);
  });
});
