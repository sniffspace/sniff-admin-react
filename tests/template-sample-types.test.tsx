import { expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { TemplatePreview } from '@/modules/builder/TemplatePreview';
import type { Layer } from '@/modules/builder/layers';

/**
 * Inspects a preset directly so no media library or page is mounted.
 * @param layer - The preset content shown by the template tile.
 * @returns The read-only preview region.
 */
function sample(layer: Layer) {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}>
    <TemplatePreview choice={{ key: 'quick', name: 'Layout', sections: [layer] }} />
  </QueryClientProvider>);
  return screen.getByRole('region', { name: 'Template preview' });
}

const pages = [
  { id: 'one', type: 'heading', v: 1, props: { text: 'First day' } },
  { id: 'two', type: 'heading', v: 1, props: { text: 'Second day' } },
];

it('shows a single slide and its position without playing a carousel in the editor', () => {
  const region = sample({ id: 'slider', type: 'carousel', v: 1, blocks: pages });
  expect(region).toHaveTextContent('First day');
  expect(region).toHaveTextContent('1 of 2');
  expect(region).not.toHaveTextContent('Second day');
  expect(screen.queryByRole('button')).toBeNull();
});

it('includes tab names and only the active panel', () => {
  const region = sample({ id: 'tabs', type: 'tabs', v: 1, props: { labels: ['Overview', 'More details'] }, blocks: pages });
  expect(region).toHaveTextContent('Overview');
  expect(region).toHaveTextContent('More details');
  expect(region).toHaveTextContent('First day');
  expect(region).not.toHaveTextContent('Second day');
});

it('shows the real comparison rows and keeps text inert', () => {
  const region = sample({ id: 'comparison', type: 'table', v: 1, props: {
    header: true, rows: [{ cells: ['Place', 'Details'] }, { cells: ['The park', '<script>demo</script>'] }],
  } });
  expect(region).toHaveTextContent('The park');
  expect(region.querySelector('script')).toBeNull();
  expect(region.querySelectorAll('th')).toHaveLength(2);
});

it('includes the quote and speaker without mounting visitor actions', () => {
  const region = sample({ id: 'quote', type: 'quote', v: 1, props: { text: 'Lovely day!', name: 'Amelia', role: 'Guest' } });
  expect(region).toHaveTextContent('Lovely day!');
  expect(region).toHaveTextContent('Amelia');
  expect(region).toHaveTextContent('Guest');
});
