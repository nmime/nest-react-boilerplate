import type { z } from 'zod';

/**
 * Search params of a route. A value the schema refuses counts as absent, so an old or mistyped link still opens the
 * page. It has to be there as `undefined`: the router keeps the raw value of every key that is missing here.
 */
export function searchOf<Schema extends z.ZodObject>(schema: Schema) {
  return (raw: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(schema.shape).map(([key, field]) => [
        key,
        (field as z.ZodType).safeParse(raw[key]).data || undefined,
      ]),
    ) as Partial<z.output<Schema>>;
}

// Every param is a plain string. The default format of the router would write "123" with quotes and read 123 as a number.
export const parseSearch = (search: string) => Object.fromEntries(new URLSearchParams(search));

export function stringifySearch(search: Record<string, unknown>): string {
  const given = Object.entries(search).flatMap(([key, value]) => (typeof value === 'string' ? [[key, value]] : []));
  const text = new URLSearchParams(given).toString();
  return text && `?${text}`;
}
