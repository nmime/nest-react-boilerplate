import { type ConfigOf, defineConfig } from '@app/core';
import { z } from 'zod';

export const jobsConfig = defineConfig('jobs', () => ({
  /**
   * Handlers running at the same time in one worker; bulk jobs leave one of them free if there are several. Each may
   * hold a database connection of the pool.
   */
  JOBS_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
}));
export type JobsConfig = ConfigOf<typeof jobsConfig>;
