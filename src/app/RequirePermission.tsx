import { Outlet, useLocation } from 'react-router';
import { useAuth } from '@/context/useAuth';
import { moduleForPath, visibleModules } from '@/data/modules';
import type { AuthState, Permission } from '@/types';
import { Forbidden } from './RouteError';

const edits: Record<string, Permission> = {
  customers: 'customers.edit', dogs: 'dogs.edit', spaces: 'spaces.edit', reviews: 'reviews.edit',
  discounts: 'discounts.edit', giftCards: 'discounts.edit', media: 'media.edit', alerts: 'alerts.edit',
  roles: 'roles.edit', admins: 'admins.edit',
};

/**
 * Checks the module first, then the specific action before mounting protected forms.
 * @param pathname - Address matched by the router.
 * @param can - Permission check for the signed-in admin.
 * @returns Whether to render the requested screen.
 */
function canOpenScreen(pathname: string, can: AuthState['can']): boolean {
  const path = decodePath(pathname).toLowerCase().replace(/\/+$/, '') || '/';
  const owner = moduleForPath(path);
  if (!owner) return true;
  if (owner.key === 'incidents' && path !== owner.path) return can('incidents.view');
  if (!can(owner.permission)) return false;
  const creating = path === owner.path + '/new';
  const editing = path.endsWith('/edit');
  if (owner.key === 'customers' && creating) return can('customers.create');
  if (owner.key === 'pages') {
    const builder = can('builder.view');
    if (creating || path.startsWith(owner.path + '/site/')) return builder && ((!creating && !editing) || can('builder.edit'));
    if (editing) return can('pages.edit') || (builder && can('builder.edit'));
  }
  const extra = edits[owner.key];
  return !extra || (!creating && !editing) || can(extra);
}

/**
 * Normalises encoded route segments to the same form as the router.
 * @param path - Browser pathname.
 * @returns Decoded path or the original malformed path for the router's error screen.
 */
function decodePath(path: string) {
  try { return decodeURIComponent(path); } catch { return path; }
}

/**
 * Prevents a denied screen from mounting or fetching data.
 * @returns The protected outlet or an accessible route back to a permitted screen.
 */
export default function RequirePermission() {
  const { can } = useAuth();
  const { pathname } = useLocation();
  if (canOpenScreen(pathname, can)) return <Outlet />;
  const first = visibleModules(can)[0];
  return <Forbidden back={first ?? { path: '/profile', label: 'My profile' }} />;
}
