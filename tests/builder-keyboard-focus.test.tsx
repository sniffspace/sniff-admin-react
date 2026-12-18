import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { http } from '../src/lib/http';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { DesignLibrary } from '../src/modules/builder/DesignLibrary';
import { builderApi, type Catalogue } from '../src/modules/builder/api';

const catalogue: Catalogue = {
  saved_section: { label: 'Saved section', holds: false, versions: [1], fields: {} },
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: {} },
  picture: { label: 'Picture', holds: false, versions: [1], fields: {} },
};

afterEach(() => vi.restoreAllMocks());

for (const [mode, tile, back] of [
  ['templates', 'Picture story', 'Back to templates'],
  ['blocks', 'Saved section', 'Back to blocks'],
] as const) {
  it('keeps keyboard focus in the library when opening and returning from ' + tile, async () => {
    const user = userEvent.setup();
    vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
    vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([
      { name: 'Another template', key: 'other', sections: [] },
      { name: 'Picture story', key: 'story', sections: [{ id: 'pic', type: 'picture', v: 1 }] },
    ]);
    render(<QueryClientProvider client={new QueryClient()}>
      <DesignLibrary mode={mode} pageKey="site_header" initialName="Header" canSave catalogue={catalogue}
        onClose={vi.fn()} onAdd={vi.fn()} onInsert={vi.fn()}
        makeFile={() => ({ format: 'sniffspace-layout', version: 1, name: 'Header', sections: [] })} />
    </QueryClientProvider>);
    const openingTile = await screen.findByRole('button', { name: tile });
    act(() => openingTile.focus());
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: back })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: tile })).toHaveFocus();
  });
}

it('announces just the open layer menu and returns focus to its trigger on Escape', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas
    pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue}
    initial={{ sections: [{ id: 'hero', type: 'section', v: 1, blocks: [
      { id: 'title', type: 'heading', v: 1, props: { text: 'Local guide' } },
    ] }] }}
  /> }]);
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  const [other, trigger] = screen.getAllByRole('button', { name: /Actions for/ });
  trigger!.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'true');
  expect(other).toHaveAttribute('aria-expanded', 'false');
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('menu')).toBeNull();
});
