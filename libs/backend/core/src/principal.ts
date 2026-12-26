import type { Permission, Role } from '@app/contracts';
import type { Locale } from '@app/i18n';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { unauthorized } from './errors';

export interface Principal {
  userId: string;
  sessionId: string;
  roles: readonly Role[];
  permissions: ReadonlySet<Permission>;
  locale: Locale;
}

/** Injection token and contract: @app/auth binds the implementation. */
export abstract class PrincipalResolver {
  /** Null without a valid session. Throw when the answer is unknown, for example when the database is down. */
  abstract resolve(request: FastifyRequest): Promise<Principal | null>;
}

const principals = new WeakMap<object, Principal>();
export const setPrincipal = (request: object, principal: Principal) => principals.set(request, principal);
export const principalOf = (request: object): Principal | null => principals.get(request) ?? null;

const requestOf = (context: ExecutionContext) => context.switchToHttp().getRequest<FastifyRequest>();

const RequiredPrincipal = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const principal = principalOf(requestOf(context));
  if (!principal) throw unauthorized();
  return principal;
});
const OptionalPrincipal = createParamDecorator((_: unknown, context: ExecutionContext) =>
  principalOf(requestOf(context)),
);

/** Set on handlers of public endpoints that still want to know who is asking. */
export const WANTS_PRINCIPAL = Symbol('wants principal');
const wantsPrincipal =
  (decorator: ParameterDecorator): ParameterDecorator =>
  (target, key, index) => {
    decorator(target, key, index);
    if (key) Reflect.defineMetadata(WANTS_PRINCIPAL, true, Reflect.get(target, key));
  };

/** The signed-in `Principal`; 401 without one. */
export const CurrentUser = (): ParameterDecorator => wantsPrincipal(RequiredPrincipal());
/** `Principal | null`, for public endpoints. */
export const MaybeUser = (): ParameterDecorator => wantsPrincipal(OptionalPrincipal());
