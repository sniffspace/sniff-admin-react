import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { AppPageSection } from '@/modules/app-pages/api';
import { cloneLayers, portableSection } from '@/modules/app-pages/nativeDesign';
import { layerFields } from '@/modules/builder/layerFields';
import { Sample } from '@/modules/builder/TemplatePreview';

const feeds = [
  ['latest_spaces', 'space_cards', 'Latest spaces'],
  ['locations', 'location_cards', 'Locations'],
  ['activity', 'activity_cards', 'Activities'],
  ['stats', 'metric_cards', 'Statistics'],
  ['testimonials', 'testimonial_tabs', 'Testimonials'],
  ['faq', 'faq_tabs', 'FAQs'],
];

it.each(feeds)('keeps %s connected after a JSON round trip without freezing the rows', (stem, type, source) => {
  const id = stem + '_section';
  const root = 'sections/' + id + '/data/';
  const section = { id, type, label: 'Custom title', fields: [{ path: root + 'title', kind: 'text' }] } as AppPageSection;
  const exported = portableSection(section, { [root + 'title']: 'My draft', [root + 'cta/label']: 'Browse',
    [root + 'tabs/0/label']: 'My guests', [root + 'tabs/1/label']: 'My hosts' });
  const block = cloneLayers(JSON.parse(JSON.stringify([exported])))[0]!.blocks![0]!;
  expect(block).toMatchObject({ type: 'home_feed', v: 1, props: { source, title: 'My draft' } });
  expect(block.props).not.toHaveProperty('items');
  if (stem === 'latest_spaces') expect(block.props?.cta_label).toBe('Browse');
  if (stem === 'faq' || stem === 'testimonials') expect(block.props).toMatchObject({ guest_label: 'My guests', host_label: 'My hosts' });
  render(<Sample node={block} depth={0} index={0} base={null} />);
  expect(screen.getByText('Live ' + source)).toBeInTheDocument();
  expect(screen.getByText('My draft')).toBeInTheDocument();
});

it('keeps host questions local and omits unrelated controls from the live locations block', () => {
  const path = 'sections/faq_section/data/items/0/question';
  const other = { id: 'faq_section', type: 'faq', label: 'Questions', fields: [{ path, kind: 'text' }] } as AppPageSection;
  expect(portableSection(other, { [path]: 'Can I host?' }).blocks?.[0]?.type).toBe('rich_text');
  const fields = { title: {}, source: {}, subtitle: {}, guest_label: {}, host_label: {}, cta_label: {} };
  const spec = { home_feed: { fields } } as unknown as Parameters<typeof layerFields>[1];
  const node = { id: 'feed', type: 'home_feed', v: 1, props: { source: 'Locations' } };
  expect(Object.keys(layerFields(node, spec)).sort()).toEqual(['source', 'title']);
  expect(Object.keys(fields)).toHaveLength(6);
});
