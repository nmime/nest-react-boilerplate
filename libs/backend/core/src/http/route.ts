import type { Endpoint, HttpMethod, InputOf, ServerResultOf } from '@app/contracts';
import { createParamDecorator, type ExecutionContext, HttpCode, RequestMapping, RequestMethod } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import type { FastifyRequest } from 'fastify';
import { parseInput } from './input';

const ENDPOINT = Symbol('endpoint');
const INTERNAL = Symbol('internal');

const methods: Record<HttpMethod, RequestMethod> = {
  GET: RequestMethod.GET,
  POST: RequestMethod.POST,
  PUT: RequestMethod.PUT,
  PATCH: RequestMethod.PATCH,
  DELETE: RequestMethod.DELETE,
};

type Handler = (...args: never[]) => unknown;
/** The first parameter is the input. An endpoint without params, query and body leaves the parameters free. */
type HandlerOf<E extends Endpoint> = (
  ...args: [keyof InputOf<E>] extends [never] ? never[] : [input: InputOf<E>, ...rest: never[]]
) => ServerResultOf<E> | Promise<ServerResultOf<E>>;

/**
 * Binds a handler to an endpoint of @app/contracts: method, path, status and access come from there, and the
 * types of the first parameter and of the result must match it.
 *
 * To set a cookie or a header, inject `@Res({ passthrough: true }) reply: FastifyReply` (`import type`) and still
 * return the result. A redirect is an endpoint with status 302 and no response schema:
 * `reply.header('location', url)`, return nothing.
 */
export function Route<E extends Endpoint>(
  endpoint: E,
): <H extends HandlerOf<E>>(target: object, key: string | symbol, descriptor: TypedPropertyDescriptor<H>) => void {
  return (target, key, descriptor) => {
    RequestMapping({ method: methods[endpoint.method], path: endpoint.path })(target, key, descriptor);
    HttpCode(endpoint.status)(target, key, descriptor);
    if (descriptor.value) Reflect.defineMetadata(ENDPOINT, endpoint, descriptor.value);
  };
}

/** The checked `params`, `query` and `body` of the endpoint, unknown fields removed; 422 when they do not fit. */
export const Input = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const endpoint = endpointOf(context.getHandler());
  if (!endpoint) throw new Error('@Input() needs @Route() on the same method');
  return parseInput(endpoint, context.switchToHttp().getRequest<FastifyRequest>());
}) as () => ParameterDecorator;

/** The client's address, taken from X-Forwarded-For only behind a trusted proxy. */
export const ClientAddress = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<FastifyRequest>().ip,
) as () => ParameterDecorator;

/**
 * Marks a route without an endpoint (health, webhook, API reference) as intended. It has no access check and no
 * rate limit, so it must be harmless or check its caller itself.
 */
export function Internal(): MethodDecorator & ClassDecorator {
  return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    if (descriptor && key) return markInternal(target, key, descriptor);
    const prototype: unknown = Reflect.get(target, 'prototype');
    for (const [name, member] of Object.entries(Object.getOwnPropertyDescriptors(prototype))) {
      if (name !== 'constructor' && typeof member.value === 'function') markInternal(target, name, member);
    }
  };
}

function markInternal(target: object, key: string | symbol, descriptor: PropertyDescriptor) {
  Reflect.defineMetadata(INTERNAL, true, descriptor.value);
  RouteConfig({ internal: true })(target, key, descriptor);
}

export const endpointOf = (handler: Handler | object): Endpoint | undefined => Reflect.getMetadata(ENDPOINT, handler);
export const isInternal = (handler: Handler | object): boolean => Reflect.getMetadata(INTERNAL, handler) === true;
/** The same mark where only the Fastify request is known. */
export const isInternalRequest = (request: FastifyRequest): boolean =>
  Reflect.get(request.routeOptions?.config ?? {}, 'internal') === true;
