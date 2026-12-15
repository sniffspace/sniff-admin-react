import { expect, it } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { liveChange, liveTargets } from '@/modules/app-pages/liveTargets';
import { selectionOfPath, type Values } from '@/modules/app-pages/pageParts';

const path = 'sections/cards/data/cards';
const page = { page_fields: [{ path: 'page/title', kind: 'text', max: 80 }], sections: [
  { id: 'cards', switch: { path: 'sections/cards/enabled' }, fields: [
    { path, kind: 'list', of: 'object', keys: [
      { key: 'title', kind: 'text', max: 6 },
      { key: 'description', kind: 'paragraphs' },
      { key: 'icon', kind: 'picture', locked: true },
    ] },
    { path: 'sections/cards/data/fixed', kind: 'text', locked: true },
  ] },
] } as unknown as AppPage;

it('keeps the same input editable across clear, retype, undo and repeated draft messages', () => {
  const rows = [{ _id: 'first', origin: 0, title: 'Shared' }, { _id: 'second', origin: 0, title: 'Shared' }];
  const values: Values = { 'page/title': '', [path]: rows };
  for (const text of ['', ' ', 'Hello', 'Shared', '']) {
    const target = liveTargets(page, values).find(item => item.path === path + '/1/title');
    expect(target).toBeDefined();
    values[path] = liveChange(values, target!, text)!;
    expect(values[path]).toEqual([rows[0], { ...rows[1], title: text }]);
    expect(liveChange(values, target!, '1234567')).toBeUndefined();
  }
  expect(liveTargets(page, values).some(target => target.path === 'page/title')).toBe(true);
});

it('keeps nested empty paragraphs addressable and does not expose locked or missing fields', () => {
  const row = { _id: 'second', origin: 0, title: 'Shared', description: ['<p>One</p>', '', '<p>Three</p>'], icon: 'locked.png' };
  const values: Values = { [path]: [row], 'sections/cards/data/fixed': 'Hidden' };
  const targets = liveTargets(page, values);
  expect(targets.map(item => item.path)).not.toContain(path + '/0/icon');
  expect(targets.find(item => item.text === 'Hidden')).toBeUndefined();
  const middle = targets.find(item => item.path === path + '/0/description/1');
  expect(middle).toBeDefined();
  expect(liveChange(values, middle!, '<p>Two</p>', 'html')).toEqual([{ ...row, description: ['<p>One</p>', '<p>Two</p>', '<p>Three</p>'] }]);
  expect(selectionOfPath(page, values, path + '/0/title')).toMatchObject({ kind: 'entry', id: 'second' });
});

it('ignores delayed text updates after a list moves or a replacement row takes its index', () => {
  const first = { _id: 'a', origin: 0, title: 'Before' };
  const second = { _id: 'b', origin: 0, title: 'Before' };
  const targets = liveTargets(page, { [path]: [first, second] });
  const original = targets.find(item => item.path === path + '/0/title')!;
  expect(liveChange({ [path]: [second, first] }, original, 'New')).toBeUndefined();
  expect(liveChange({ [path]: [second] }, original, 'New')).toBeUndefined();
});
