import type { z } from 'zod';

/**
 * Search params of a route, checked with a schema, usually the query of an endpoint. A value the schema refuses is
 * dropped, so an old or mistyped link still opens the page. Dropped means present as undefined: the router lays the
 * result over the raw params. The page size never comes from the URL.
 */
export function searchOf<Schema extends z.ZodObject>(schema: Schema) {
  return (raw: Record<string, unknown>) => {
    const fields = Object.entries(schema.shape).map(([key, field]) => {
      const value = key === 'limit' ? undefined : (field as z.ZodType).safeParse(raw[key]).data;
      return [key, value === '' ? undefined : value];
    });
    return Object.fromEntries(fields) as Partial<Omit<z.output<Schema>, 'limit'>>;
  };
}

// Every param is a plain string. The default format of the router would write "123" with quotes and read 123 as a number.
export const parseSearch = (search: string) => Object.fromEntries(new URLSearchParams(search));

export function stringifySearch(search: Record<string, unknown>): string {
  const given = Object.entries(search).flatMap(([key, value]) => (typeof value === 'string' ? [[key, value]] : []));
  const text = new URLSearchParams(given).toString();
  return text && `?${text}`;
}
