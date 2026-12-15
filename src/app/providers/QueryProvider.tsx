import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/lib/queryClient';
import { session } from '@/lib/session';

/**
 * Separates cached responses by account and permission set, including changes in other tabs.
 * @param props - Application children, including the sign-in callback.
 * @returns A query provider scoped to the current access rights.
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const generation = useSyncExternalStore(session.subscribe, () => session.generation);
  const scope = useMemo(() => ({ generation, client: createQueryClient() }), [generation]);
  useEffect(() => () => {
    if (scope.generation !== session.generation) scope.client.clear();
  }, [scope]);
  return <QueryClientProvider client={scope.client}>{children}</QueryClientProvider>;
}
