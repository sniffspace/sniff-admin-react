import { http } from '@/lib/http';
import type { Flag, Id, ListResult, Permission } from '@/types';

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
  /** false = no myAdmin action exists for it, so only full-access roles hold it. */
  assignable: boolean;
  myadmin_actions: string[];
}

/** masked = no access code yet (the stored masked copy); ok/unavailable/missing/unreadable after one. */
export type IdentityState = 'masked' | 'ok' | 'unavailable' | 'missing' | 'unreadable';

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

export const accessApi = {
  roles: (signal?: AbortSignal) => http.get<{ rows: RoleSummary[]; catalogue: CatalogueEntry[] }>('/roles', { signal }),
  role: (id: Id, signal?: AbortSignal) => http.get<{ role: RoleSummary; catalogue: CatalogueEntry[] }>(`/roles/${id}`, { signal }),
  createRole: (body: { name: string; permissions: Permission[] }) => http.post<{ role: RoleSummary }>('/roles', body),
  updateRole: (id: Id, body: RoleSave) => http.put<{ role: RoleSummary }>(`/roles/${id}`, body),
  deleteRole: (id: Id) => http.delete<{ id: Id }>(`/roles/${id}`),

  admins: (params: Record<string, string | number | string[]>, signal?: AbortSignal) =>
    http.get<ListResult<AdminUser> & { identity_revealed: boolean; notice: string | null }>('/admins', { params, signal }),
  updateAdmin: (id: Id, body: { roll_id?: Id; active?: Flag; is_2fa_enable?: Flag }) => http.patch<AdminUser>(`/admins/${id}`, body),
  grantAdmin: (body: { user_id: Id; roll_id: Id }) => http.post<AdminUser>('/admins', body),
  revokeAdmin: (id: Id) => http.delete<{ id: Id }>(`/admins/${id}`),
  signOutAdmin: (id: Id) => http.post<{ ended: number }>(`/admins/${id}/sign-out`),
};

export const accessKeys = {
  roles: ['roles'] as const,
  role: (id: Id) => ['roles', id] as const,
  admins: (key: string) => ['admins', key] as const,
  adminsAll: ['admins'] as const,
};
