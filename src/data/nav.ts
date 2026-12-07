import type { ModuleDef, ModuleGroup, Permission } from '@/types';
import { visibleModules } from './modules';

export interface NavSection {
  group: ModuleGroup;
  items: ModuleDef[];
}

/**
 * The sidebar order, by how often the work comes up (owner, 3 Dec 2026: "proper order"): the day's
 * bookings first, then the people and listings behind them, chat, money, reports and marketing. A group
 * with nothing the session may open is not shown.
 */
const GROUP_ORDER: readonly ModuleGroup[] = [
  'Overview',
  'Bookings',
  'People',
  'Listings',
  'Communication',
  'Finance',
  'Reports',
  'Marketing',
  'System',
];

export function buildNav(can: (...p: Permission[]) => boolean): NavSection[] {
  const modules = visibleModules(can);
  return GROUP_ORDER.map((group) => ({ group, items: modules.filter((m) => m.group === group) })).filter(
    (section) => section.items.length > 0,
  );
}
