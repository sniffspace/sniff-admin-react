import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import { http } from '../src/lib/http';

const catalogue: Catalogue = {
  section: { versions: [1], label: 'Section', holds: true, fields: {} },
  heading: { versions: [1], label: 'Heading', holds: false, fields: { text: { label: 'the heading', kind: 'text', max: 300 } } },
};

beforeEach(() => {
  vi.spyOn(builderApi, 'styles').mockResolvedValue({});
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([]);
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/**
 * Opens a one-heading page in the editor.
 *
 * @param sharedPart - The site part to edit instead of a page.
 * @param entryKind - The saved design to edit instead of a page.
 * @returns The keyboard and pointer driver.
 */
function editor(sharedPart?: 'header' | 'footer', entryKind?: 'saved_section' | 'template') {
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas
    pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue} sharedPart={sharedPart} entryKind={entryKind} canPublish
    initial={{ sections: [{ id: 'hero', type: 'section', v: 1, blocks: [
      { id: 'title', type: 'heading', v: 1, props: { text: 'Neighbourhood guide' } },
    ] }] }}
  /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

const canvas = () => screen.getByRole('region', { name: 'Page canvas' });
const part = (name: string) => document.querySelector(`[data-studio="${name}"]`) as HTMLElement;
const sidePanel = () => part('side');

it('names the page in its one bar and leaves no second row of buttons above the canvas', () => {
  editor();
  const bar = screen.getByRole('group', { name: 'Page editing tools' });
  expect(within(bar).getByRole('heading', { level: 1, name: 'Park guide' })).toBeVisible();
  expect(within(bar).getByRole('link', { name: 'Back to pages' })).toHaveAttribute('href', '/marketing/pages');
  expect(within(bar).getByRole('button', { name: 'Publish' })).toBeVisible();
  expect(screen.queryByText(/Double-click text to type/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit selection' })).toBeNull();
});

it('opens block settings in the side panel instead of covering the page', async () => {
  const user = editor();
  await user.click(screen.getByRole('button', { name: /Heading Neighbourhood/ }));
  const settings = screen.getByRole('dialog', { name: /settings/i });
  expect(canvas()).not.toContainElement(settings);
  expect(part('dock')).toContainElement(settings);
  expect(settings).not.toHaveAttribute('aria-modal');
  // One way back, always in the same corner.
  expect(within(settings).getAllByRole('button', { name: /^Back to/ })).toHaveLength(1);
  expect(within(settings).queryByRole('button', { name: 'Close editor' })).toBeNull();
  await user.click(within(settings).getByRole('button', { name: /^Back to/ }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(sidePanel()).getByRole('button', { name: /Heading Neighbourhood/ })).toHaveFocus();
});

it('adds blocks from the side panel, and shows whole templates in one large window', async () => {
  const user = editor();
  await user.click(screen.getByRole('button', { name: 'Add block' }));
  expect(part('dock')).toContainElement(screen.getByRole('dialog', { name: 'Add block' }));
  await user.click(within(screen.getByRole('group', { name: 'Page editing tools' })).getByRole('button', { name: 'Templates' }));
  const library = screen.getByRole('dialog', { name: 'Design library' });
  expect(library).toHaveAttribute('aria-modal', 'true');
  expect(part('dock')).not.toContainElement(library);
});

it('hides the side panel for more room and brings it back for the next edit', async () => {
  const user = editor();
  await user.click(screen.getByRole('button', { name: 'Hide panel' }));
  expect(canvas().closest('[data-panel]')).toHaveAttribute('data-panel', 'closed');
  await user.click(screen.getByRole('button', { name: 'Add block' }));
  expect(canvas().closest('[data-panel]')).toHaveAttribute('data-panel', 'open');
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('button', { name: 'Hide panel' }));
  await user.click(screen.getByRole('button', { name: 'Show panel' }));
  expect(canvas().closest('[data-panel]')).toHaveAttribute('data-panel', 'open');
});

it('gives the header and footer the same screen, with their menus first in the side panel', () => {
  editor('footer');
  const bar = screen.getByRole('group', { name: 'Page editing tools' });
  expect(within(bar).getByRole('heading', { level: 1 })).toHaveTextContent('Park guide');
  const tabs = within(screen.getByRole('group', { name: 'Editing panel' }));
  expect(tabs.getAllByRole('button').map(button => button.textContent)).toEqual(['Menus', 'Layers']);
  expect(tabs.getByRole('button', { name: 'Menus' })).toHaveAttribute('aria-pressed', 'true');
  expect(sidePanel()).toContainElement(screen.getByRole('region', { name: 'Site design settings' }));
});

it('leads back to the list the design came from, and to its earlier versions', () => {
  editor(undefined, 'saved_section');
  const bar = within(screen.getByRole('group', { name: 'Page editing tools' }));
  expect(bar.getByRole('link', { name: 'Back to saved sections' })).toHaveAttribute('href', '/marketing/pages/site/library/saved_section');
  expect(bar.getByRole('link', { name: 'Page history' })).toHaveAttribute('href', '/marketing/pages/site/library/saved_section/guide');
});
