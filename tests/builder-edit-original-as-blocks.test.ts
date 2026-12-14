import { expect, it } from 'vitest';
import type { AppPageSection } from '../src/modules/app-pages/api';
import { convertOriginal, type Design } from '../src/modules/app-pages/nativeDesign';

it('converts a static section in place and keeps the original available for restoration', () => {
  const section = { id: 'intro', label: 'Our story', fields: [
    { kind: 'text', path: 'sections/intro/data/title' },
    { kind: 'text', path: 'sections/intro/data/button_label' },
    { kind: 'link', path: 'sections/intro/data/button_url' },
  ] } as AppPageSection;
  const design: Design = { version: 1, order: ['intro', 'next'], names: {}, styles: { intro: { padding: 'sm' } }, hidden: [], blocks: [] };
  const values = { 'sections/intro/data/title': 'Our story', 'sections/intro/data/button_label': 'Visit us', 'sections/intro/data/button_url': '/about-us' };
  const next = convertOriginal(design, section, values);
  const [copy] = next.blocks;
  expect(copy?.blocks?.map(b => b.type)).toEqual(['heading', 'button']);
  expect(copy?.blocks?.[1]?.props).toMatchObject({ label: 'Visit us', href: '/about-us' });
  expect(copy?.style).toEqual(design.styles.intro);
  expect(next.order).toEqual(['intro', copy?.id, 'next']);
  expect(next.hidden).toEqual(['intro']);
  expect(design.hidden).toEqual([]);
});
