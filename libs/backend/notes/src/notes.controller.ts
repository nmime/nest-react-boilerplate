import { type InputOf, notesApi } from '@app/contracts';
import { CurrentUser, Input, type Principal, Route } from '@app/core';
import { Controller } from '@nestjs/common';
import { NotesService } from './notes.service';

@Controller()
export class NotesController {
  constructor(private readonly notes: NotesService) {}

  @Route(notesApi.list)
  list(@Input() { query }: InputOf<typeof notesApi.list>, @CurrentUser() user: Principal) {
    return this.notes.list(user.userId, query);
  }

  @Route(notesApi.get)
  get(@Input() { params }: InputOf<typeof notesApi.get>, @CurrentUser() user: Principal) {
    return this.notes.get(user.userId, params.id);
  }

  @Route(notesApi.create)
  create(@Input() { body }: InputOf<typeof notesApi.create>, @CurrentUser() user: Principal) {
    return this.notes.create(user.userId, body);
  }

  @Route(notesApi.update)
  update(@Input() { params, body }: InputOf<typeof notesApi.update>, @CurrentUser() user: Principal) {
    return this.notes.update(user.userId, params.id, body);
  }

  @Route(notesApi.remove)
  remove(@Input() { params }: InputOf<typeof notesApi.remove>, @CurrentUser() user: Principal) {
    return this.notes.remove(user.userId, params.id);
  }
}
