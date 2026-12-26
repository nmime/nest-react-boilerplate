import { grantRole, seedUsers, User } from '@app/auth';
import type { Role } from '@app/contracts';
import { CoreModule } from '@app/core';
import { DatabaseModule, newId, UnitOfWork } from '@app/database';
import { Note } from '@app/notes';
import type { EntityManager } from '@mikro-orm/postgresql';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { entities } from '../features';

@Module({ imports: [CoreModule.forRoot({ name: 'cli' }), DatabaseModule.forRoot({ entities })] })
class CliModule {}

async function inTransaction(work: (em: EntityManager) => Promise<unknown>): Promise<void> {
  // What goes wrong is thrown, and the command line prints it once.
  const app = await NestFactory.createApplicationContext(CliModule, { logger: false, abortOnError: false });
  try {
    await app.get(UnitOfWork).run(work);
  } finally {
    await app.close();
  }
}

export const grantRoleTo = (email: string, role: Role) => inTransaction((em) => grantRole(em, email, role));

/** `pnpm dev` runs it every time, so it only adds what is missing. */
export const seed = () =>
  inTransaction(async (em) => {
    await seedUsers(em);
    const { id: userId } = await em.findOneOrFail(User, { email: 'user@example.com' });
    if ((await em.count(Note, { userId })) > 0) return;
    for (const [title, body] of notes) em.create(Note, { id: newId(), userId, title, body });
  });

const notes = [
  ['Welcome', 'These notes are an example. Edit them, delete them, or write your own.'],
  ['Groceries', 'Milk\nBread\nCoffee'],
  ['Ideas for the weekend', 'Repair the bicycle, then try the new route along the river.'],
] as const;
