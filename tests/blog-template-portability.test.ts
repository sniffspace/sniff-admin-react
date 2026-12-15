import { expect, it } from 'vitest';
import { cloneLayers, designOf, exportDesign, makeLayer, portableSection } from '@/modules/app-pages/nativeDesign';
import type { AppPage } from '@/modules/app-pages/api';

const base = 'sections/blog_section/data/';
const title = base + 'title';
const label = base + 'cta/label';
const enabled = 'sections/blog_section/enabled';
const section = {
  id: 'blog_section', type: 'article_cards', heading: 'Blog', label: 'Blog', locked: false,
  switch: { path: enabled }, fields: [{ path: title, kind: 'text' }, { path: label, kind: 'text' }],
};
const page = { key: 'home', sections: [section] } as AppPage;
const values = { [enabled]: true, [title]: 'Tips for dogs', [label]: 'All articles' };

it('carries the live article grid with its unsaved wording through save, import, repeat insert and reload', () => {
  const d = designOf(page, '');
  d.names.blog_section = 'Dog stories';
  const file = exportDesign(page, values, d, 'Blog', 'blog_section');
  const copy = cloneLayers(JSON.parse(JSON.stringify(file)).sections);
  expect(copy[0]?.advanced?.label).toBe('Dog stories');
  expect(copy[0]?.blocks).toHaveLength(1);
  const feed = copy[0]!.blocks![0]!;
  expect(feed).toMatchObject({ type: 'news_list', v: 1, props: { title: 'Tips for dogs', cta_label: 'All articles' } });
  expect(feed.props).not.toHaveProperty('items');
  expect(feed.id).not.toBe(file.sections[0]!.blocks![0]!.id);
  expect(cloneLayers(copy)[0]?.blocks?.[0]?.id).not.toBe(feed.id);
  expect(file.native).toBeUndefined();
});

it('preserves a placed article list, honours hidden fields and excludes removed sections', () => {
  const box = makeLayer('box', true);
  const parent = { ...makeLayer('section', true), blocks: [box] };
  const d = { ...designOf(page, ''), order: [parent.id], blocks: [parent], slots: { [box.id]: 'blog_section' }, hiddenFields: [label] };
  const output = exportDesign(page, values, d, 'Placed', parent.id);
  const feed = output.sections[0]?.blocks?.[0]?.blocks?.[0];
  expect(feed).toMatchObject({ type: 'news_list', props: { show_cta: false } });
  expect(exportDesign(page, { ...values, [enabled]: false }, d, 'Hidden', 'blog_section').sections).toHaveLength(0);
  expect(exportDesign(page, values, { ...d, hidden: ['blog_section'] }, 'Removed', 'blog_section').sections).toHaveLength(0);
  expect(portableSection({ ...page.sections[0]!, id: 'other', type: 'static' }, values).blocks?.[0]?.type).toBe('heading');
});
