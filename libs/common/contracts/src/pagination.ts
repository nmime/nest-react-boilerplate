import { z } from 'zod';
import { textSchema } from './fields';

/** Every list is newest first and pages forward by an opaque cursor. Extend it: `pageQuery.extend({ search })`. */
export const pageQuery = z.object({
  cursor: textSchema().min(1).max(512).optional(),
  limit: z.coerce.number<number | string>().int().min(1).max(100).default(20),
});
export type PageQuery = z.output<typeof pageQuery>;

export function page<Item extends z.ZodType>(item: Item) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}
