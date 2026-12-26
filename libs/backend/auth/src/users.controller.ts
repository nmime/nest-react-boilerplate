import { type InputOf, usersApi } from '@app/contracts';
import { CurrentUser, Input, type Principal, Route } from '@app/core';
import { Controller } from '@nestjs/common';
import { UsersAdminService } from './users-admin.service';

@Controller()
export class UsersController {
  constructor(private readonly users: UsersAdminService) {}

  @Route(usersApi.list)
  list(@Input() { query }: InputOf<typeof usersApi.list>) {
    return this.users.list(query);
  }

  @Route(usersApi.stats)
  stats() {
    return this.users.stats();
  }

  @Route(usersApi.get)
  get(@Input() { params }: InputOf<typeof usersApi.get>) {
    return this.users.get(params.id);
  }

  @Route(usersApi.block)
  block(@Input() { params, body }: InputOf<typeof usersApi.block>, @CurrentUser() actor: Principal) {
    return this.users.block({ actor, userId: params.id, ...body });
  }

  @Route(usersApi.unblock)
  unblock(@Input() { params, body }: InputOf<typeof usersApi.unblock>, @CurrentUser() actor: Principal) {
    return this.users.unblock({ actor, userId: params.id, ...body });
  }

  @Route(usersApi.setRoles)
  setRoles(@Input() { params, body }: InputOf<typeof usersApi.setRoles>, @CurrentUser() actor: Principal) {
    return this.users.setRoles({ actor, userId: params.id, ...body });
  }

  @Route(usersApi.revokeSessions)
  revokeSessions(@Input() { params, body }: InputOf<typeof usersApi.revokeSessions>, @CurrentUser() actor: Principal) {
    return this.users.revokeSessions({ actor, userId: params.id, ...body });
  }
}
