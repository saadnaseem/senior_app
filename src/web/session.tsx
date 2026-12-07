import { createContext, useContext } from 'react';
import type { Me } from '../shared/types';

export interface Session {
  me: Me;
  refresh: () => Promise<void>;
  signOut: () => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession outside a signed-in screen');
  return s;
}
