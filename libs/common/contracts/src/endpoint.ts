import type { z } from 'zod';
import type { Permission } from './permissions';

/** `public`: anyone. `user`: any signed-in account. Otherwise the permission the account must hold. */
export type Access = 'public' | 'user' | Permission;
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface EndpointShape {
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  response?: z.ZodType;
}

export interface Endpoint<Shape extends EndpointShape = EndpointShape> {
  readonly method: HttpMethod;
  readonly path: string;
  readonly access: Access;
  readonly summary: string;
  readonly status: number;
  readonly schemas: Shape;
}

interface EndpointDefinition extends EndpointShape {
  method: HttpMethod;
  /** Starts with `/api/`; plural kebab-case segments and `:name` parameters. */
  path: string;
  access: Access;
  summary: string;
  /** Default 200, or 204 when there is no response schema. */
  status?: number;
}

type ShapeOf<Definition> = Omit<Definition, 'method' | 'path' | 'access' | 'summary' | 'status'>;

/** Describes one endpoint once; the server route and every client derive their types and checks from it. */
export function endpoint<const Definition extends EndpointDefinition>(
  definition: Definition,
): Endpoint<ShapeOf<Definition>> {
  const { method, path, access, summary, status, ...schemas } = definition;
  return { method, path, access, summary, status: status ?? (schemas.response ? 200 : 204), schemas };
}

type InputPart = 'params' | 'query' | 'body';
type Schemas<E extends Endpoint> = E['schemas'];
type DeclaredParts<E extends Endpoint> = Extract<keyof Schemas<E>, InputPart>;
type OutputOfSchema<Schema> = Schema extends z.ZodType ? z.output<Schema> : never;
type InputOfSchema<Schema> = Schema extends z.ZodType ? z.input<Schema> : never;
type OptionalParts<E extends Endpoint> = {
  [Part in DeclaredParts<E>]: Record<never, never> extends InputOfSchema<Schemas<E>[Part]> ? Part : never;
}[DeclaredParts<E>];
type Simplify<T> = { [Key in keyof T]: T[Key] };

/** What a server handler receives: parsed values, only for the parts the endpoint declares. */
export type InputOf<E extends Endpoint> = { [Part in DeclaredParts<E>]: OutputOfSchema<Schemas<E>[Part]> };

/** What a client sends. A part whose fields are all optional may be left out. */
export type RequestOf<E extends Endpoint> = Simplify<
  { [Part in Exclude<DeclaredParts<E>, OptionalParts<E>>]: InputOfSchema<Schemas<E>[Part]> } & {
    [Part in OptionalParts<E>]?: InputOfSchema<Schemas<E>[Part]>;
  }
>;

/** What a client gets back. */
export type OutputOf<E extends Endpoint> =
  Schemas<E> extends { response: infer Response extends z.ZodType } ? z.output<Response> : void;

/** What a server handler may return: the wire type before encoding, so dates may be Date objects. */
export type ServerResultOf<E extends Endpoint> =
  Schemas<E> extends { response: infer Response extends z.ZodType } ? z.input<Response> : void;
