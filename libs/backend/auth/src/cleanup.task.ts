import { PeriodicTask } from '@app/core';
import { sql } from '@app/database';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';

const batch = 1000;

/** Expired rows are already refused everywhere; this only keeps the tables small. Safe on every replica at once. */
@Injectable()
export class PurgeExpiredTask extends PeriodicTask {
  readonly name = 'auth.purge-expired';
  readonly everyMs = 3_600_000;

  constructor(private readonly em: EntityManager) {
    super();
  }

  async run(signal: AbortSignal): Promise<void> {
    for (const table of ['sessions', 'one_time_tokens']) {
      while (!signal.aborted && (await this.purge(table)) === batch);
    }
  }

  private async purge(table: string): Promise<number> {
    const rows = await sql(
      this.em.fork(),
      `delete from ${table} where id in (
         select id from ${table} where expires_at < now() order by expires_at limit ? for update skip locked
       ) returning id`,
      [batch],
    );
    return rows.length;
  }
}
