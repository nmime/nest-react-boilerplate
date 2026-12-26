import type { Access } from '@app/contracts';
import { type CanActivate, type ExecutionContext, Logger } from '@nestjs/common';
import type { ModuleRef } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { forbidden, unauthorized } from '../errors';
import { type Principal, PrincipalResolver, setPrincipal, WANTS_PRINCIPAL } from '../principal';
import { requestContext } from '../request-context';
import { endpointOf, isInternal } from './route';

/** Enforces the `access` of every endpoint. A route that says nothing about access is closed. */
export class AccessGuard implements CanActivate {
  private readonly logger = new Logger(AccessGuard.name);

  constructor(private readonly modules: ModuleRef) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const access = endpointOf(handler)?.access;
    if (!access) {
      if (isInternal(handler)) return true;
      this.logger.error(`${context.getClass().name}.${handler.name} has neither @Route() nor @Internal()`);
      throw forbidden();
    }
    if (access !== 'public' || Reflect.hasMetadata(WANTS_PRINCIPAL, handler)) {
      const principal = await this.identify(context.switchToHttp().getRequest<FastifyRequest>());
      if (!mayUse(access, principal)) throw principal ? forbidden() : unauthorized();
    }
    return true;
  }

  private async identify(request: FastifyRequest): Promise<Principal | null> {
    // Looked up late: the auth module binds it, and a process with only public endpoints has none.
    const principal = await this.modules.get(PrincipalResolver, { strict: false }).resolve(request);
    if (!principal) return null;
    setPrincipal(request, principal);
    const context = requestContext.current();
    if (context) context.userId = principal.userId;
    return principal;
  }
}

function mayUse(access: Access, principal: Principal | null): boolean {
  if (access === 'public') return true;
  return principal !== null && (access === 'user' || principal.permissions.has(access));
}
