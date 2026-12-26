import type { Me } from '@app/contracts';
import { createContext, useContext } from 'react';

export const CurrentUser = createContext<Me | null>(null);

/** The signed-in account, for everything inside the shell. Elsewhere use `useSession`. */
export function useCurrentUser(): Me {
  const user = useContext(CurrentUser);
  if (!user) throw new Error('useCurrentUser works only inside the shell');
  return user;
}
