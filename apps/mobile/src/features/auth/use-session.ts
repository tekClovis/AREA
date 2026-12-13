import { useSyncExternalStore } from 'react';
import { getSession, subscribe, type Session } from './session.ts';

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession);
}
