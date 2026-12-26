import { person, problem, stubApi } from '@app/client/testing';
import { meApi, permissionsOf, type Role } from '@app/contracts';

export const signedIn = (...roles: Role[]) =>
  person({ email: 'ann@example.com', displayName: 'Ann Admin', roles, permissions: [...permissionsOf(roles)] });
export const signedOut = problem('unauthorized', 401);

/** An API that knows who is signed in and nothing else yet. */
export const asRole = (...roles: Role[]) => stubApi().on(meApi.get, signedIn(...roles));
