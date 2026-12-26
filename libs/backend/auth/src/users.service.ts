import type { InputOf, meApi } from '@app/contracts';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { User } from './entities';

@Injectable()
export class UsersService {
  constructor(private readonly em: EntityManager) {}

  /** What people may change about themselves; a field left out stays. */
  async update(userId: string, changes: InputOf<typeof meApi.update>['body']): Promise<void> {
    const user = await this.em.findOneOrFail(User, userId);
    this.em.assign(user, changes);
    await this.em.flush();
  }
}
