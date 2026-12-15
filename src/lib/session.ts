/**
 * The signed-in admin, as the browser remembers it between page loads: the
 * session token the API issued and a snapshot of who it belongs to (so the
 * shell paints the right name, role and menu on the first frame; the API's
 * /auth/me answer refreshes it underneath).
 *
 * localStorage can be blocked (private mode, hardened browsers): the app then
 * works for the life of the tab and simply cannot remember a session.
 */
import type { SessionUser } from '@/types';

const TOKEN_KEY = 'sniff-admin-token';
const USER_KEY = 'sniff-admin-user';

type Listener = () => void;
const listeners = new Set<Listener>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignored - see the note above */
  }
}
function notify(): void {
  void session.generation;
  listeners.forEach((listener) => listener());
}

/* One cached snapshot object per stored value: useSyncExternalStore compares by
   identity, so parsing fresh JSON on every read would re-render forever. */
let cachedUserRaw: string | null = null;
let cachedUser: SessionUser | null = null;
let previousToken: string | null = null;
let previousAccess = '';
let currentAccess = '';
let generation = 0;

export const session = {
  get token(): string | null {
    return read(TOKEN_KEY);
  },
  get isSignedIn(): boolean {
    return read(TOKEN_KEY) !== null;
  },
  get user(): SessionUser | null {
    const raw = read(USER_KEY);
    if (raw !== cachedUserRaw) {
      cachedUserRaw = raw;
      try {
        const saved = raw ? (JSON.parse(raw) as SessionUser & { user?: SessionUser }) : null;
        const value = saved?.user ? { ...saved.user, permissions: saved.permissions } : saved;
        cachedUser = value?.role && Array.isArray(value.permissions) && value.permissions.every(key => typeof key === 'string') ? value : null;
      } catch {
        cachedUser = null;
      }
      currentAccess = cachedUser ? JSON.stringify([cachedUser.id, cachedUser.role.id, [...cachedUser.permissions].sort()]) : '';
    }
    return cachedUser;
  },
  /** A non-secret cache boundary that changes only when account access changes. */
  get generation(): number {
    const token = session.token;
    void session.user;
    if (token !== previousToken || currentAccess !== previousAccess) {
      previousToken = token;
      previousAccess = currentAccess;
      generation++;
    }
    return generation;
  },
  set(token: string, user: SessionUser): void {
    write(TOKEN_KEY, token);
    write(USER_KEY, JSON.stringify(user));
    notify();
  },
  updateUser(user: SessionUser): void {
    write(USER_KEY, JSON.stringify(user));
    notify();
  },
  clear(): void {
    write(TOKEN_KEY, null);
    write(USER_KEY, null);
    notify();
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/* Another tab signing out (or in) is reflected here too. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === TOKEN_KEY || event.key === USER_KEY || event.key === null) notify();
  });
}
