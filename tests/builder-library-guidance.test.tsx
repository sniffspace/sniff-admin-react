import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { DesignLibrary } from '../src/modules/builder/DesignLibrary';
import { builderApi } from '../src/modules/builder/api';
import { http } from '../src/lib/http';
import { isNewPage, startPage } from '../src/modules/builder/pageTemplates';
import type { Layer } from '../src/modules/builder/layers';

const heading: Layer = { id: 'opening', type: 'heading', v: 1, props: { text: 'Our park', level: 1 } };
const body: Layer = { id: 'hero', type: 'section', v: 1, blocks: [heading] };

afterEach(() => vi.restoreAllMocks());

it.each([{ style: { colour: 'brand.primary' } }, { advanced: { hide_on: ['phone'] } }, { from: 'original' }])(
  'does not silently replace a customised or imported heading when applying a page template', settings => {
    const existing = { sections: [{ ...body, blocks: [{ ...heading, ...settings }] }] };
    expect(isNewPage(existing)).toBe(false);
    expect(startPage(existing, [body])).toBeNull();
  },
);

it('offers a way out of a filtered template list and separates block and template searches', async () => {
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([
    { name: 'Welcome', category: 'Page templates', key: 'page', sections: [body] },
    { name: 'Picture slider', key: 'slider', category: 'Pictures', sections: [body] },
  ]);
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DesignLibrary mode="templates" pageTemplates="first" initialName="Test" canSave
      catalogue={{ heading: { label: 'Heading', holds: false, versions: [1], fields: {} } }}
      onClose={vi.fn()} onAdd={vi.fn()} onInsert={vi.fn()}
      makeFile={() => ({ format: 'sniffspace-layout', version: 1, name: 'Test', sections: [body] })} />
  </QueryClientProvider>);
  await screen.findByRole('button', { name: 'Welcome' }, { timeout: 30000 });
  const search = screen.getByRole('searchbox', { name: 'Search designs' });
  fireEvent.change(search, { target: { value: 'slider' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search all categories' }));
  expect(screen.getByRole('button', { name: 'Picture slider' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Blocks' }));
  // Single blocks open in the side panel, with a search of their own.
  expect(screen.getByRole('searchbox', { name: 'Search designs' })).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Heading' })).toBeVisible();
}, 60000);
