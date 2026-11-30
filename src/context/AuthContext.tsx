import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthState, Permission, SessionUser } from '@/types';
import { session } from '@/lib/session';
import { authApi } from '@/modules/auth/api';
import { AuthContext } from './useAuth';

/**
 * Who is signed in, from the session store, refreshed from /auth/me when the
 * app opens so a role change made by another admin takes effect on the next
 * load without signing out.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const user = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.user,
    () => null,
  );
  const isSignedIn = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.isSignedIn,
    () => false,
  );

  const refresh = useCallback(async () => {
    if (!session.isSignedIn) return;
    try {
      const me = await authApi.me();
      session.updateUser(me);
    } catch {
      /* A failed refresh keeps the last snapshot; a 401 has already cleared the session. */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    try {
      await authApi.signOut();
    } catch {
      /* The server may already consider us gone; the browser forgets either way. */
    }
    session.clear();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthState>(() => {
    const held = new Set<Permission>(user?.permissions ?? []);
    return {
      user,
      isSignedIn,
      can: (...permissions) => permissions.every((p) => held.has(p)),
      canAny: (...permissions) => permissions.some((p) => held.has(p)),
      signOut,
      refresh,
    };
  }, [user, isSignedIn, signOut, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export type { SessionUser };
