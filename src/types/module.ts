import type { Permission } from './auth';

export type ModuleGroup =
  | 'Overview'
  | 'Operations'
  | 'People'
  | 'Listings'
  | 'Bookings'
  | 'Finance'
  | 'Reports'
  | 'Marketing'
  | 'Communication'
  | 'System';

/**
 * One entry per admin screen family. The sidebar, the route guard and the
 * breadcrumbs all read this list, so a module exists in exactly one place.
 */
export interface ModuleDef {
  key: string;
  label: string;
  path: string;
  group: ModuleGroup;
  /** The permission needed to open it; the sidebar hides what the session cannot open. */
  permission: Permission;
  /** lucide icon name, resolved in the sidebar. */
  icon: string;
  /** A "+ New …" shortcut in the header. */
  quickCreate?: { label: string; path: string; permission: Permission };
  hideInNav?: boolean;
}
