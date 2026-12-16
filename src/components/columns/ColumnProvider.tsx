import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { useAuth } from '@/context/useAuth';
import { moduleForPath } from '@/data/modules';
import { http } from '@/lib/http';
import { ColumnContext, type Snapshot } from './columnModel';

/**
 * Reads one small snapshot per account and role. Page, sort and filter changes reuse the same result.
 * @param props - The current admin route.
 * @returns A route-specific view of the session's column preferences.
 */
export function ColumnProvider({ children }: { children: ReactNode }) {
  const { user, can } = useAuth();
  const location = useLocation();
  const [toolbar, setToolbar] = useState<HTMLSpanElement | null>(null);
  const module = moduleForPath(location.pathname);
  const queryKey = ['column-visibility', user?.id ?? 0, user?.role.id ?? 0] as const;
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const result = await http.get<Snapshot>('/column-visibility', { signal });
      if (typeof result?.enabled !== 'boolean' || !result.defaults || !result.personal) throw new Error('Column settings unavailable');
      return result;
    },
    enabled: Boolean(user && module && module.path !== '/'),
    staleTime: 60_000, retry: false,
  });
  if (!module || !user) return children;
  const suffix = location.pathname.slice(module.path.length).toLowerCase().replace(/\/\d+(?=\/|$)/g, '/detail')
    .replace(/[^a-z0-9_-]+/g, '.').replace(/\.$/, '');
  const guestLedger = module.key === 'transactions' && new URLSearchParams(location.search).get('view') === 'guest';
  const permission = module.key === 'pages' && suffix.startsWith('.site.') ? 'builder.view' : module.permission;
  const list = permission + ':' + module.key.toLowerCase() + suffix + (guestLedger ? '.guest' : '');
  const target = location.state?.columnRole;
  const targetRole = Number.isSafeInteger(target) && target > 0 && can('admins.view', 'roles.edit') ? Number(target) : undefined;
  return <ColumnContext.Provider key={queryKey.join(':')} value={{
    toolbar, setToolbar, list, label: guestLedger ? 'Guest transactions' : module.label, permission, state: query.data, failed: query.isError,
    queryKey, ownRole: Number(user.role.id), targetRole, retry: () => void query.refetch(),
  }}>{children}</ColumnContext.Provider>;
}
