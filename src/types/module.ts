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
  /** One of its records, in lower case ("user"): the top bar then says "New user", "View user" and "Edit user". */
  noun?: string;
  /** Screens under its address that have a fixed name and are not a record ("logs" in /spaces/logs). */
  named?: readonly string[];
  /** A "+ New …" shortcut in the header. */
  quickCreate?: { label: string; path: string; permission: Permission };
  hideInNav?: boolean;
}
