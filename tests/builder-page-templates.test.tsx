// Whole page templates (design 7.6): where they are offered, and what happens on a page that was just made.
import { createRequire } from 'node:module';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { DesignLibrary } from '@/modules/builder/DesignLibrary';
import { builderApi, type Catalogue } from '@/modules/builder/api';
import { checkPage } from '@/modules/builder/pageCheck';
import { isNewPage, startPage } from '@/modules/builder/pageTemplates';
import type { BuilderContent, Layer } from '@/modules/builder/layers';
import { http } from '@/lib/http';

// The server's real templates and block rules, so the two sides can't drift apart.
const server = createRequire(import.meta.url);
const { catalogue: templates } = server('../../node-admin/src/modules/builder/builder.templates.js') as { catalogue: { key: string; name: string; category: string; sections: Layer[] }[] };
const { editorBlocks } = server('../../node-admin/src/modules/builder/builder.blocks.js') as { editorBlocks: Catalogue };
const pages = templates.filter(item => item.category === 'Page templates');
const fresh = (): BuilderContent => ({ sections: [{ id: 'section-1', type: 'section', v: 1, blocks: [{ id: 'heading-1', type: 'heading', v: 1, props: { text: 'Winter walks', level: 1 } }] }] });
const flat = (nodes: Layer[]): Layer[] => nodes.flatMap(node => [node, ...flat(node.blocks ?? [])]);

it('knows a page nobody has changed yet', () => {
  expect(isNewPage(fresh())).toBe(true);
  const [start] = fresh().sections;
  expect(isNewPage({ sections: [] })).toBe(true);
  expect(isNewPage({ sections: [start!, { ...start!, id: 'two' }] })).toBe(false);
  expect(isNewPage({ sections: [{ ...start!, blocks: [...start!.blocks!, { id: 't', type: 'text', v: 1, props: { text: 'Mine' } }] }] })).toBe(false);
  expect(isNewPage({ sections: [{ ...start!, props: { background_picture: 'mine.webp' } }] })).toBe(false);
  expect(isNewPage({ sections: [{ ...start!, blocks: [{ id: 't', type: 'text', v: 1, props: { text: 'Mine' } }] }] })).toBe(false);
});

it('a page template takes the place of the starting section and keeps the page name as its title', () => {
  for (const template of pages.filter(item => item.key !== 'page_blank')) {
    const page = startPage(fresh(), template.sections)!;
    const titles = flat(page.sections).filter(node => node.type === 'heading' && node.props?.level === 1);
    expect(titles.map(node => node.props?.text), template.key).toEqual(['Winter walks']);
    expect(flat(page.sections).some(node => node.id === 'section-1')).toBe(false);
    expect(checkPage(page, editorBlocks).errors, template.key).toEqual([]);
    expect(checkPage(page, editorBlocks).warnings, template.key).toEqual([]);
  }
  expect(JSON.stringify(pages)).not.toContain('Winter walks');
});

it('leaves a page with work in it, and a layout without a title, to the normal insert', () => {
  const landing = pages.find(item => item.key === 'page_landing')!;
  const worked = fresh();
  worked.sections.push({ id: 'two', type: 'section', v: 1, blocks: [] });
  expect(startPage(worked, landing.sections)).toBeNull();
  expect(startPage(fresh(), templates.find(item => item.key === 'cards')!.sections)).toBeNull();
  expect(startPage(fresh(), pages.find(item => item.key === 'page_blank')!.sections)).toBeNull();
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit'] }));
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('not needed'));
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue(templates);
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 1 });
});
afterEach(() => { vi.restoreAllMocks(); });
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Opens the library on its own, as the editors of original pages and shared parts do. */
const treeOf = fresh();
const destination = { tree: { blocks: treeOf.sections, order: ['section-1'] }, point: { id: 'section-1', side: 'after' as const }, choose: vi.fn() };
const library = (offer?: 'first' | 'listed') => render(<QueryClientProvider client={client()}>
  <DesignLibrary mode="templates" destination={destination} pageTemplates={offer} catalogue={editorBlocks} initialName="Park" canSave onClose={vi.fn()} onTry={vi.fn()} onAdd={vi.fn()} onInsert={vi.fn()}
    makeFile={() => ({ format: 'sniffspace-layout', version: 1, name: 'Park', sections: [] })} />
</QueryClientProvider>);

it('offers whole pages only where a whole page is built, and first on a new page', async () => {
  const first = library('first');
  expect(await screen.findByRole('button', { name: /^Landing page/ })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('Page templates');
  expect(screen.queryByRole('button', { name: /^Comparison table/ })).toBeNull();
  // Every whole page has its own small drawing, and replaces the starting title, so no position is asked.
  expect(first.container.ownerDocument.querySelectorAll('[data-page]')).toHaveLength(13);
  expect(screen.queryByRole('combobox', { name: 'Insert position' })).toBeNull();
  first.unmount();
  const listed = library('listed');
  expect(await screen.findByRole('button', { name: /^Landing page/ })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('All');
  expect(screen.getByRole('combobox', { name: 'Insert position' })).toBeInTheDocument();
  listed.unmount();
  library();
  expect(await screen.findByRole('button', { name: /^Comparison table/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Landing page/ })).toBeNull();
  expect(within(screen.getByRole('combobox', { name: 'Category' })).queryByRole('option', { name: 'Page templates' })).toBeNull();
});

it('starts a new page from a template in the editor, and Undo brings the first section back', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas pageKey="walks" pageName="Winter walks" marker="1.1" canPublish catalogue={editorBlocks} initial={fresh()} /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={client()}><RouterProvider router={router} /></QueryClientProvider>);
  await user.click(screen.getByRole('button', { name: 'Templates' }));
  expect(screen.getByRole('combobox', { name: 'Category' })).toHaveValue('Page templates');
  await user.click(await screen.findByRole('button', { name: /^Questions page/ }));
  // The bar floats over the end of the page, so it comes after the canvas, and the keyboard goes straight to it.
  const insert = await screen.findByRole('button', { name: 'Insert template' });
  expect(insert).toHaveFocus();
  const canvas = screen.getByRole('region', { name: 'Page canvas' });
  expect(canvas.lastElementChild).toContainElement(insert);
  await user.click(insert);
  const layers = within(screen.getByRole('region', { name: 'Layers' }));
  expect(await layers.findByText('For guests', { selector: 'small' })).toBeInTheDocument();
  expect(layers.getAllByText('Winter walks', { selector: 'small' })).toHaveLength(1);
  // The layout's own sample title must not stay beside the page's name.
  const sample = flat(pages.find(item => item.key === 'page_questions')!.sections).find(node => node.props?.level === 1)!;
  expect(layers.queryByText(String(sample.props!.text), { selector: 'small' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(layers.queryByText('For guests', { selector: 'small' })).toBeNull());
  expect(layers.getAllByText('Winter walks', { selector: 'small' })).toHaveLength(1);
});
