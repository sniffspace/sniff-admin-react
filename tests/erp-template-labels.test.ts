import { expect, it } from 'vitest';
import { designOf, exportDesign, makeLayer } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';

const id = 'blog_section';
const original = { id, type: 'article_cards', heading: 'Blog', label: 'Blog', locked: false,
  switch: { path: 'enabled' }, fields: [{ path: 'sections/blog_section/data/title', kind: 'text' }] };
const page = { key: 'home', sections: [original] } as AppPage;
const values = { enabled: true, 'sections/blog_section/data/title': 'Article heading' };

it('keeps an original section name and appearance on standalone, page and placed exports', () => {
  const design = designOf(page, '');
  design.names[id] = 'Stories for walkers';
  design.styles[id] = { backgroundColor: '#ffffff' };
  for (const scope of [id, undefined]) {
    const section = exportDesign(page, values, design, 'Saved', scope).sections[0]!;
    expect(section.advanced?.label).toBe('Stories for walkers');
    expect(section.style).toEqual(design.styles[id]);
    expect(section.blocks?.[0]?.props?.title).toBe('Article heading');
    expect(section.id).not.toBe(id);
  }
  const box = makeLayer('box', true);
  const parent = { ...makeLayer('section', true), blocks: [box] };
  const placed = { ...design, order: [parent.id], blocks: [parent], slots: { [box.id]: id } };
  const saved = exportDesign(page, values, placed, 'Placed').sections[0]!.blocks![0]!;
  expect(saved.advanced?.label).toBe('Stories for walkers');
  expect(saved.style).toEqual(design.styles[id]);
  expect(saved.blocks?.[0]?.props?.title).toBe('Article heading');
  expect(box.style).toBeUndefined();
});
