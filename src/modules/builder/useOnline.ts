import { useSyncExternalStore } from 'react';

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

/** Follows the browser's connection. Returns false only when the browser is certain there is none. */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
