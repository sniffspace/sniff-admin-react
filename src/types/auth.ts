import type { Id } from './common';

/**
 * Roles are rows of the shared `dtm_rolls` table (Administrator, Operation
 * Manager, Operator). The admin never hard-codes a role id: it asks "does this
 * session hold permission X?" and the API decides from the role's grants.
 */
export interface Role {
  id: Id;
  name: string;
}

/**
 * Permission keys are `<module>.<action>`; the full list lives in
 * `data/permissions.ts` and the SAME list in the API. A module route states the
 * permission it needs, the sidebar shows what the session may open, and every
 * button that writes checks before it renders.
 */
export type Permission = `${string}.${string}`;

/** What the API returns from /auth/me and what `session` keeps as a snapshot. */
export interface SessionUser {
  id: Id;
  name: string;
  email: string;
  role: Role;
  permissions: Permission[];
  /** Initials for the avatar, computed by the API so every screen agrees. */
  avatar: string;
}

export interface AuthState {
  user: SessionUser | null;
  isSignedIn: boolean;
  can: (...permissions: Permission[]) => boolean;
  canAny: (...permissions: Permission[]) => boolean;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}
