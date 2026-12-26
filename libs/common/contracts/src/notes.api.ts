import { z } from 'zod';
import { endpoint } from './endpoint';
import { idSchema, isoDate, searchSchema, textSchema } from './fields';
import { page, pageQuery } from './pagination';

export const noteSchema = z.object({
  id: idSchema,
  title: z.string(),
  body: z.string(),
  createdAt: isoDate,
  updatedAt: isoDate,
});
export type Note = z.output<typeof noteSchema>;

export const noteContentSchema = z.object({
  title: textSchema().trim().min(1).max(200),
  body: textSchema().max(10_000).default(''),
});

const noteParams = z.object({ id: idSchema });

export const notesApi = {
  list: endpoint({
    method: 'GET',
    path: '/api/notes',
    access: 'user',
    summary: 'My notes, newest first; search matches the title or the text',
    query: pageQuery.extend({ search: searchSchema.optional() }),
    response: page(noteSchema),
  }),
  get: endpoint({
    method: 'GET',
    path: '/api/notes/:id',
    access: 'user',
    summary: 'One of my notes',
    params: noteParams,
    response: noteSchema,
  }),
  create: endpoint({
    method: 'POST',
    path: '/api/notes',
    access: 'user',
    status: 201,
    summary: 'Write a note',
    body: noteContentSchema,
    response: noteSchema,
  }),
  update: endpoint({
    method: 'PUT',
    path: '/api/notes/:id',
    access: 'user',
    summary: 'Replace the title and text of a note',
    params: noteParams,
    body: noteContentSchema,
    response: noteSchema,
  }),
  remove: endpoint({
    method: 'DELETE',
    path: '/api/notes/:id',
    access: 'user',
    summary: 'Delete a note',
    params: noteParams,
  }),
};
