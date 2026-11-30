import { Outlet, useLocation } from 'react-router';
import { useAuth } from '@/context/useAuth';
import { moduleForPath } from '@/data/modules';
import { Forbidden } from './RouteError';

/**
 * A screen the session may not open shows Forbidden - not a blank page, not a
 * redirect. A path no module owns is a 404, which the router handles; this
 * component is about permission and nothing else.
 */
export default function RequirePermission() {
  const { can } = useAuth();
  const { pathname } = useLocation();
  const owner = moduleForPath(pathname);

  const permission = /^\/incident-reports\/\d+\/?$/.test(pathname) ? 'incidents.view' : owner?.permission;
  if (permission && !can(permission)) return <Forbidden />;
  return <Outlet />;
}
