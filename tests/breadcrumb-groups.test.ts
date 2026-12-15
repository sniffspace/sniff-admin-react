import { expect, it } from 'vitest';
import { buildNav } from '@/data/nav';

const sources = import.meta.glob<string>('../src/modules/**/*.tsx', { query: '?raw', import: 'default', eager: true });

it('every breadcrumb that starts with a menu group names the group its module sits under in the menu', () => {
  const groupOf = new Map(buildNav(() => true).flatMap(group => group.items.map(item => [item.label, group.group] as const)));
  const found: string[] = [];
  const wrong: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    for (const [, group, label] of source.matchAll(/\[\{ label: '([^']+)' \}, \{ label: '([^']+)'/g)) {
      const expected = groupOf.get(label!);
      if (!expected) continue;
      found.push(label!);
      if (expected !== group) wrong.push(`${file}: ${group} > ${label}, the menu says ${expected}`);
    }
  }
  expect(wrong).toEqual([]);
  for (const list of ['Users', 'Bookings', 'Spaces', 'Dogs', 'Reviews', 'SS Bank']) expect(found).toContain(list);
});
