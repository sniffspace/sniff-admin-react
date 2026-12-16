import type { MenuGroup } from './layers';

/**
 * Describes where a group appears, independently of its editable heading.
 * @param slot - Public renderer slot.
 * @returns The fixed menu name or numbered position.
 */
export function menuPlacement(slot: string) {
  const [kind, n] = slot.split('.');
  if (kind === 'primary') return 'Desktop';
  if (kind === 'legal') return 'Legal';
  const index = Number(n) + 1;
  return kind === 'mobile' ? 'Phone ' + index : 'Column ' + index + (kind === 'sub' ? ' lower' : '');
}

/**
 * Keeps a new menu in the same position as the visitor layout, before the legal links.
 * @param slot - The visitor layout's fixed or numbered position.
 * @returns Its order, with each lower group after the corresponding column.
 */
function slotOrder(slot: string) {
  if (slot === 'primary') return -1;
  if (slot === 'legal') return Number.MAX_SAFE_INTEGER;
  const [kind, index] = slot.split('.');
  return Number(index) * 2 + (kind === 'sub' ? 1 : 0);
}

/**
 * Chooses the first free position without overwriting an existing menu.
 * @param part - The shared area being edited.
 * @param groups - The draft's current menu overrides.
 * @returns The new slot, sorted groups and button label, or null at capacity.
 */
export function nextGroup(part: 'header' | 'footer', groups: MenuGroup[]) {
  const header = part === 'header';
  const prefix = header ? 'mobile.' : 'column.';
  const desktop = header && !groups.some(group => group.slot === 'primary');
  const slot = desktop ? 'primary' : Array.from({ length: 16 }, (_, i) => prefix + i)
    .find(value => !groups.some(group => group.slot === value));
  if (!slot || groups.length >= 32) return null;
  const next = [...groups, { slot, title: desktop ? 'Desktop menu' : 'New menu', links: [] }];
  return {
    groups: next.sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)),
    slot,
    label: desktop ? 'Add desktop menu' : header ? 'Add mobile menu group' : 'Add footer menu group',
  };
}
