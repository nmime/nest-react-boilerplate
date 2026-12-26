import type { InputOf, notesApi } from '@app/contracts';
import { notFound } from '@app/core';
import { idFromCursor, newId, pageById } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { Note } from './note.entity';

type ListQuery = InputOf<typeof notesApi.list>['query'];
type NoteContent = InputOf<typeof notesApi.create>['body'];

/** Every query names the owner, so a note of somebody else looks exactly like one that does not exist. */
@Injectable()
export class NotesService {
  constructor(private readonly em: EntityManager) {}

  async list(userId: string, { cursor, limit, search }: ListQuery) {
    const before = idFromCursor(cursor);
    const pattern = search && containing(search);
    const notes = await this.em.find(
      Note,
      {
        userId,
        ...(before && { id: { $lt: before } }),
        ...(pattern && { $or: [{ title: { $ilike: pattern } }, { body: { $ilike: pattern } }] }),
      },
      { orderBy: { id: 'desc' }, limit: limit + 1 },
    );
    return pageById(notes, limit, (note) => note);
  }

  async get(userId: string, id: string): Promise<Note> {
    const note = await this.em.findOne(Note, { id, userId });
    if (!note) throw notFound();
    return note;
  }

  async create(userId: string, content: NoteContent): Promise<Note> {
    const note = this.em.create(Note, { id: newId(), userId, ...content });
    await this.em.flush();
    return note;
  }

  async update(userId: string, id: string, content: NoteContent): Promise<Note> {
    const note = await this.get(userId, id);
    this.em.assign(note, content);
    await this.em.flush();
    return note;
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.em.nativeDelete(Note, { id, userId });
    if (removed === 0) throw notFound();
  }
}

/** The text itself anywhere in the column: `%`, `_` and `\` lose their special meaning. */
const containing = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
