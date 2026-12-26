import { authApi, type Me, meApi, type Permission } from '@app/contracts';
import { CancelledError, queryOptions, useQuery } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import type { ApiError } from '../api/api-error';
import { isUnauthorized } from '../api/api-error';
import { useApiMutation } from '../api/hooks';
import { type AppQueryClient, sessionKey, useAppQueryClient } from '../api/query-client';

const sessionQuery = (client: AppQueryClient) =>
  queryOptions<Me | null, ApiError>({
    queryKey: sessionKey,
    queryFn: async ({ signal }) => {
      try {
        return await client.api.call(meApi.get, {}, { signal });
      } catch (error) {
        if (isUnauthorized(error)) return null;
        throw error;
      }
    },
    // Notices a sign-in or sign-out in another tab.
    refetchOnWindowFocus: true,
  });

/** Who is signed in, or null; asks the API only when that is not known yet. For router guards. */
export async function ensureSession(client: AppQueryClient): Promise<Me | null> {
  try {
    return await client.ensureQueryData(sessionQuery(client));
  } catch (error) {
    // refreshSession replaced the request this call was waiting for.
    if (error instanceof CancelledError) return ensureSession(client);
    throw error;
  }
}

/** Asks the API again. Await it after a sign-in and before navigating, so that guards see the new session. */
export async function refreshSession(client: AppQueryClient): Promise<Me | null> {
  // A request that started before the sign-in would answer "signed out".
  await client.cancelQueries({ queryKey: sessionKey });
  return client.fetchQuery({ ...sessionQuery(client), staleTime: 0 });
}

type SessionState = { status: 'signed-in'; user: Me } | { status: 'loading' | 'signed-out'; user: null };

function stateOf(user: Me | null | undefined): SessionState {
  if (user) return { status: 'signed-in', user };
  return { status: user === null ? 'signed-out' : 'loading', user: null };
}

export function useSession() {
  const client = useAppQueryClient();
  const { data: user, error } = useQuery(sessionQuery(client));
  const logout = useApiMutation(authApi.logout);
  return {
    ...stateOf(user),
    /** Set when the API could not be asked; the status then stays as it was. */
    error,
    can: (permission: Permission) => user?.permissions.includes(permission) ?? false,
    refresh: () => refreshSession(client),
    signingOut: logout.isPending,
    /** Never rejects: a failure goes to the error policy and leaves the session as it is. */
    signOut: async () => {
      try {
        await logout.mutateAsync();
      } catch {
        return;
      }
      await client.cancelQueries({ queryKey: sessionKey });
      client.setQueryData(sessionKey, null);
    },
  };
}

/** Runs the route guards again when somebody signs in or out, here or in another tab, or gets other permissions. */
export function useSessionGuards(router: AnyRouter): void {
  const { status, user, error } = useSession();
  // While the API cannot be asked, the guards have treated the visitor as a guest.
  const known = status !== 'loading' || error !== null;
  const access = known ? [user?.id, ...(user?.permissions ?? [])].join() : undefined;
  const seen = useRef(access);
  useEffect(() => {
    // The first answer is the one the guards have already used.
    if (seen.current !== undefined && seen.current !== access) void router.invalidate();
    seen.current = access;
  }, [router, access]);
}
