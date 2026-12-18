import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import type { BuilderContent } from '../src/modules/builder/layers';
import { http } from '../src/lib/http';

const words = { text: { label: 'the text', kind: 'text' as const, max: 5000 } };
const catalogue: Catalogue = {
  section: { versions: [1], label: 'Section', holds: true, fields: {} },
  box: { versions: [1], label: 'Box', holds: true, fields: {} },
  text: { versions: [1], label: 'Text', holds: false, fields: words },
  heading: { versions: [1], label: 'Heading', holds: false, fields: { text: { label: 'the heading', kind: 'text', max: 300 } } },
  tabs: { versions: [1], label: 'Tabs', holds: true, fields: { labels: { label: 'the tab names', kind: 'strings', max: 80, maxCount: 12 } } },
};
const page: BuilderContent = { sections: [{ id: 'hero', type: 'section', v: 1, blocks: [{
  id: 'guide', type: 'tabs', v: 1, props: { labels: ['Arrival', 'Rules'] },
  blocks: [{ id: 'gate', type: 'text', v: 1, props: { text: 'Use the side gate.' } }, { id: 'lead', type: 'text', v: 1, props: { text: 'Keep dogs on lead.' } }],
}] }] };

beforeEach(() => {
  vi.spyOn(builderApi, 'styles').mockResolvedValue({});
  vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([]);
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
});
afterEach(() => { vi.restoreAllMocks(); });

it('adds a block inside one tab from its settings, next to the words already there', async () => {
  const user = userEvent.setup();
  const save = vi.spyOn(builderApi, 'save').mockResolvedValue({ draft_token: '1.2' } as Awaited<ReturnType<typeof builderApi.save>>);
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue} canPublish initial={page} /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  await user.click(screen.getByRole('button', { name: 'Tabs' }));
  const settings = screen.getByRole('dialog', { name: /Tabs settings/i });
  // Tabs are edited right here, so nothing claims that there is nothing to fill in.
  expect(within(settings).queryByText(/Nothing to fill in/)).toBeNull();
  await user.click(within(settings).getByRole('button', { name: 'Rules' }));
  await user.click(within(settings).getByRole('button', { name: 'Add block to this tab' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Add block' })).getByRole('button', { name: /^Heading/ }));
  // The new block's own settings open at once, as they do for any other new block.
  expect(screen.getByRole('dialog', { name: /Heading settings/i })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  const tabs = (save.mock.calls.at(-1)![2] as BuilderContent).sections[0]?.blocks?.[0];
  expect(tabs?.props?.labels).toEqual(['Arrival', 'Rules']);
  expect(tabs?.blocks?.[0]?.id).toBe('gate');
  expect(tabs?.blocks?.[1]).toMatchObject({ type: 'box', blocks: [{ id: 'lead' }, { type: 'heading' }] });
});
