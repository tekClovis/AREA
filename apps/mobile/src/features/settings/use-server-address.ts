import { useSyncExternalStore } from 'react';
import { getServerAddress, subscribe } from './server-address.ts';

export function useServerAddress(): string {
  return useSyncExternalStore(subscribe, getServerAddress);
}
