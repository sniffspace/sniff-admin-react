import type { ModuleDef, ModuleGroup, Permission } from '@/types';
import { visibleModules } from './modules';

export interface NavSection {
  group: ModuleGroup;
  items: ModuleDef[];
}

const GROUP_ORDER: readonly ModuleGroup[] = [
  'Overview', 'Operations', 'Finance', 'Marketing', 'Bookings', 'Listings', 'Communication', 'Reports', 'System',
];
const OPERATIONS = ['bookings', 'customers', 'spaces', 'dogs'];

/**
 * Builds the client's navigation without exposing hidden or unauthorised modules.
 * @param can - Checks the current administrator's permissions.
 * @returns Non-empty sections in the order shown in the sidebar.
 */
export function buildNav(can: (...p: Permission[]) => boolean): NavSection[] {
  const modules = visibleModules(can);
  return GROUP_ORDER.map((group) => {
    const items = modules.filter((m) => m.group === group);
    if (group === 'Operations') items.sort((a, b) => OPERATIONS.indexOf(a.key) - OPERATIONS.indexOf(b.key));
    return { group, items };
  }).filter((section) => section.items.length > 0);
}
