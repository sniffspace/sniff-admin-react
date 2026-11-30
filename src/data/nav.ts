import type { ModuleDef, ModuleGroup, Permission } from '@/types';
import { visibleModules } from './modules';

export interface NavSection {
  group: ModuleGroup;
  items: ModuleDef[];
}

/** The sidebar order. A group with nothing the session may open is not shown. */
const GROUP_ORDER: readonly ModuleGroup[] = [
  'Overview',
  'People',
  'Listings',
  'Bookings',
  'Finance',
  'Reports',
  'Marketing',
  'Communication',
  'System',
];

export function buildNav(can: (...p: Permission[]) => boolean): NavSection[] {
  const modules = visibleModules(can);
  return GROUP_ORDER.map((group) => ({ group, items: modules.filter((m) => m.group === group) })).filter(
    (section) => section.items.length > 0,
  );
}
