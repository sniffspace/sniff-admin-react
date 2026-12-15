import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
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
  const token = useSyncExternalStore(
    (listener) => session.subscribe(listener),
    () => session.token,
    () => null,
  );
  const isSignedIn = Boolean(token);

  const refresh = useCallback(async () => {
    if (!token || session.token !== token) return;
    const generation = session.generation;
    try {
      const me = await authApi.me();
      if (generation === session.generation) session.updateUser(me);
    } catch {
      /* A failed refresh keeps the last snapshot; a 401 has already cleared the session. */
    }
  }, [token]);

  const previousToken = useRef(token);
  useEffect(() => {
    // Sign-in already returned the current permissions. Recheck restored and switched accounts.
    if (previousToken.current !== null) void refresh();
    previousToken.current = token;
    const recheck = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('admin-permission-changed', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('admin-permission-changed', recheck);
    };
  }, [refresh, token]);

  const signOut = useCallback(async () => {
    if (session.token !== token) return;
    try {
      await authApi.signOut();
    } catch {
      /* The server may already consider us gone; the browser forgets either way. */
    }
    if (session.token === token) session.clear();
    queryClient.clear();
  }, [queryClient, token]);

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
