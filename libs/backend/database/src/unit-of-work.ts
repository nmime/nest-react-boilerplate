import { EntityManager, RequestContext } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';

@Injectable()
export class UnitOfWork {
  constructor(private readonly em: EntityManager) {}

  /**
   * Runs `work` in a transaction of its own and with an empty identity map, then flushes and commits; an error rolls
   * everything back. Pass the given `em` on: a nested `run` opens a second, independent transaction.
   */
  run<T>(work: (em: EntityManager) => Promise<T>): Promise<T> {
    return this.em.fork().transactional(work);
  }

  /** Gives work outside an HTTP request what a request has: injected `EntityManager`s share one private context. */
  withContext<T>(work: () => Promise<T>): Promise<T> {
    return RequestContext.create(this.em, work);
  }
}
