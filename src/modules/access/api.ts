import { http } from '@/lib/http';
import type { Flag, Id, ListResult, Permission, StatusDef } from '@/types';

export interface RoleSummary {
  id: Id;
  name: string;
  access_level: 'admin' | 'all';
  access_type: 'all' | 'selected' | 'exclude';
  full_access: boolean;
  permissions: Permission[];
  users: number;
  updated_date: string | null;
}

export interface CatalogueEntry {
  key: Permission;
  /** Whether the permission can be granted individually on this installation. */
  assignable: boolean;
  full_access_only: boolean;
  /** Other permissions stored by the same action and always changed together. */
  linked_permissions?: Permission[];
}

/** masked = no access code yet (the stored masked copy); ok/unavailable/missing/unreadable after one. */
/* 'pending': after the access code, still being read by the server - the masked copy shows for a moment. */
export type IdentityState = 'masked' | 'pending' | 'ok' | 'unavailable' | 'missing' | 'unreadable';

export interface AdminUser {
  id: Id;
  firstname: string;
  /** The masked copy until the access code is entered, then the real surname / email. */
  lastname: string | null;
  email: string | null;
  identity: IdentityState;
  role: { id: Id; name: string } | null;
  active: Flag;
  is_2fa_enable: Flag;
  last_login_time: string | null;
}

export interface RoleSave {
  name?: string;
  permissions?: Permission[];
  full_access?: boolean;
}

export interface NewAdmin {
  firstname: string;
  lastname: string;
  email: string;
  roll_id: Id;
  password: string;
  challenge_id: string;
  verification_code: string;
}

export interface AdminChallenge {
  challenge_id: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
}

interface Candidates {
  rows: { id: Id; label: string; detail: string }[];
  has_more: boolean;
  notice: string | null;
  identity_revealed: boolean;
}

export const accessApi = {
  roles: (signal?: AbortSignal, search = '') =>
    http.get<{ rows: RoleSummary[]; catalogue: CatalogueEntry[]; total: number; available: number }>(
      '/roles', { signal, params: search ? { search } : undefined },
    ),
  role: (id: Id, signal?: AbortSignal) => http.get<{ role: RoleSummary; catalogue: CatalogueEntry[] }>(`/roles/${id}`, { signal }),
  createRole: (body: { name: string; permissions: Permission[] }) => http.post<{ role: RoleSummary }>('/roles', body),
  updateRole: (id: Id, body: RoleSave) => http.put<{ role: RoleSummary }>(`/roles/${id}`, body),
  deleteRole: (id: Id) => http.delete<{ id: Id }>(`/roles/${id}`),

  admins: (params: Record<string, string | number | string[]>, signal?: AbortSignal) =>
    http.get<ListResult<AdminUser> & { identity_revealed: boolean; notice: string | null }>('/admins', { params, signal }),
  updateAdmin: (id: Id, body: { roll_id?: Id; active?: Flag; is_2fa_enable?: Flag }) => http.patch<AdminUser>(`/admins/${id}`, body),
  grantAdmin: (body: { user_id: Id; roll_id: Id }) => http.post<AdminUser>('/admins', body),
  candidates: (search: string, page: number, signal?: AbortSignal) =>
    http.get<Candidates>('/admins/candidates', { params: { search, page }, signal }),
  verifyAdmin: (email: string) => http.post<AdminChallenge>('/admins/verification', { email }),
  createAdmin: (body: NewAdmin) => http.post<{ id: Id }>('/admins/new', body),
  revokeAdmin: (id: Id) => http.delete<{ id: Id }>(`/admins/${id}`),
  signOutAdmin: (id: Id) => http.post<{ ended: number }>(`/admins/${id}/sign-out`),
};

export const accessKeys = {
  roles: ['roles'] as const,
  role: (id: Id) => ['roles', id] as const,
  admins: (key: string) => ['admins', key] as const,
  adminsAll: ['admins'] as const,
};

/**
 * Every status an admin account can have: the word on its badge and the colour of the badge, the list
 * row and the colour key (owner, 3 Dec 2026). "Deactivated" is grey here as it is for customers.
 */
export const ADMIN_STATUS = {
  active: { label: 'Active', tone: 'success' },
  deactivated: { label: 'Deactivated', tone: 'neutral' },
} as const satisfies Record<string, StatusDef>;

/**
 * An admin account's status.
 *
 * @param {Pick<AdminUser, 'active'>} u - The admin account.
 * @returns {StatusDef} The status's word and colour.
 */
export const adminStatus = (u: Pick<AdminUser, 'active'>): StatusDef => (u.active === '1' ? ADMIN_STATUS.active : ADMIN_STATUS.deactivated);
