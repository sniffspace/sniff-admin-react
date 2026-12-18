import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { EditorPopover } from '../src/modules/builder/EditorPopover';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import { http } from '../src/lib/http';

const catalogue: Catalogue = {
  section: { versions: [1], label: 'Section', holds: true, fields: {} },
  heading: { versions: [1], label: 'Heading', holds: false, fields: { text: { label: 'the heading', kind: 'text', max: 300 } } },
};

/**
 * Opens a local block editor with a single nested heading and no network requests.
 *
 * @param sharedPart - The optional shared area the editor controls.
 * @returns The keyboard and pointer driver for this draft.
 */
function editor(sharedPart?: 'header' | 'footer') {
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas
    pageKey="guide" pageName="Park guide" marker="1.1" catalogue={catalogue} sharedPart={sharedPart}
    initial={{ sections: [{ id: 'hero', type: 'section', v: 1, blocks: [
      { id: 'title', type: 'heading', v: 1, props: { text: 'Neighbourhood guide' } },
    ] }] }}
  /> }], { initialEntries: ['/edit'] });
  render(<QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

it('opens settings from a selected layer without a separate Settings tab in either toolbar', async () => {
  const user = editor();
  expect(screen.queryAllByRole('button', { name: 'Settings' })).toHaveLength(0);
  const layers = within(screen.getByRole('group', { name: 'Editor panels' })).getByRole('button', { name: 'Layers' });
  await user.click(layers);
  const heading = screen.getByRole('button', { name: /Heading Neighbourhood/ });
  await user.dblClick(heading);
  expect(screen.getByRole('dialog')).toHaveAccessibleName(/settings/i);
  expect(layers).toHaveAttribute('aria-pressed', 'true');
  await user.keyboard('{Escape}');
  expect(heading).toHaveFocus();
});

it('keeps header and footer controls accessible as Menus on desktop and phone', () => {
  const styles = vi.spyOn(builderApi, 'styles').mockResolvedValue({});
  try {
    editor('footer');
    expect(screen.getAllByRole('button', { name: 'Menus' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  } finally {
    styles.mockRestore();
  }
});

it('opens a readable phone canvas on small screens and honours an explicit desktop choice', async () => {
  vi.stubGlobal('innerWidth', 390);
  try {
    const user = editor();
    expect(screen.getByRole('button', { name: 'Phone' })).toHaveAttribute('aria-pressed', 'true');
    const desktop = screen.getByRole('button', { name: 'Desktop' });
    await user.click(desktop);
    expect(desktop).toHaveAttribute('aria-pressed', 'true');
  } finally {
    vi.unstubAllGlobals();
  }
});

it('opens the selected block editor after insertion and keeps placement controls available', async () => {
  const user = editor();
  await user.click(screen.getByRole('button', { name: 'Add block' }));
  const library = screen.getByRole('dialog', { name: 'Add block' });
  await user.click(within(library).getByRole('button', { name: 'Heading' }));
  const details = screen.getByRole('dialog', { name: /settings/i });
  expect(within(details).getByRole('textbox', { name: 'Heading' })).toBeVisible();
  expect(within(details).getByRole('button', { name: 'Remove from draft' })).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Canvas' })).toHaveAttribute('aria-pressed', 'true');
});

it('places only the chosen editor above the page and hands focus back after Escape', async () => {
  const user = editor();
  const add = screen.getByRole('button', { name: 'Add block' });
  await user.click(screen.getByRole('button', { name: /Heading Neighbourhood/ }));
  expect(screen.getByRole('dialog')).toHaveAccessibleName(/settings/i);
  await user.click(add);
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  const picker = screen.getByRole('dialog', { name: 'Add block' });
  await user.type(within(picker).getByRole('searchbox'), 'xxxx');
  expect(within(picker).getByRole('status')).toHaveTextContent(/no blocks/i);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(add).toHaveFocus();
});

it('never obscures the preview with a previous settings panel', async () => {
  const user = editor();
  await user.click(screen.getByRole('button', { name: /Heading Neighbourhood/ }));
  await user.click(screen.getByRole('button', { name: 'Preview' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Back to editing' }));
  expect(screen.getByRole('button', { name: /Heading Neighbourhood/ })).toHaveAttribute('aria-pressed', 'true');
});

it('returns focus to a layer action button after keyboard navigation and dismissal', async () => {
  const user = editor();
  const trigger = screen.getAllByRole('button', { name: /Actions for/ })[0]!;
  await user.click(trigger);
  expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('menuitem', { name: 'Rename' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(trigger).toHaveFocus();
  expect(screen.queryByRole('menu')).toBeNull();
});

it('stops the second click on a layer reaching a newly opened control without blocking a fresh click', async () => {
  const change = vi.fn();
  render(<EditorPopover open title="Edit selected part" onClose={() => undefined}>
    <button type="button" onClick={change}>Show section</button>
  </EditorPopover>);
  const show = screen.getByRole('button', { name: 'Show section' });
  expect(fireEvent.mouseDown(show, { detail: 2 })).toBe(false);
  fireEvent.click(show, { detail: 2 });
  expect(change).not.toHaveBeenCalled();
  await userEvent.click(show);
  expect(change).toHaveBeenCalledOnce();
});

it('respects Escape already handled by a child and leaves the parent open', async () => {
  const close = vi.fn();
  const user = userEvent.setup();
  render(<EditorPopover open title="Settings" onClose={close}>
    <button type="button" onKeyDown={event => event.preventDefault()}>Close suggestions</button>
  </EditorPopover>);
  await user.click(screen.getByRole('button', { name: 'Close suggestions' }));
  await user.keyboard('{Escape}');
  expect(close).not.toHaveBeenCalled();
});

it('changes library tools from the toolbar and loads appearance settings only when needed', async () => {
  const styles = vi.spyOn(builderApi, 'styles').mockResolvedValue({});
  const templates = vi.spyOn(builderApi, 'layoutTemplates').mockResolvedValue([]);
  const library = vi.spyOn(http, 'get').mockResolvedValue({ rows: [], total_pages: 0 });
  try {
    const user = editor();
    expect(styles).not.toHaveBeenCalled();
    const tools = within(screen.getByRole('group', { name: 'Page editing tools' }));
    await user.click(tools.getByRole('button', { name: 'Add block' }));
    await user.click(tools.getByRole('button', { name: 'Templates' }));
    const dialog = screen.getByRole('dialog', { name: 'Design library' });
    expect(within(dialog).getByRole('button', { name: 'Templates' })).toHaveAttribute('aria-pressed', 'true');
    // With nothing searched for, an empty list says how templates get there.
    expect(await within(dialog).findByText('Templates you save appear here, ready for any page.')).toBeVisible();
    expect(templates).toHaveBeenCalledOnce();
    expect(styles).not.toHaveBeenCalled();
  } finally {
    styles.mockRestore();
    templates.mockRestore();
    library.mockRestore();
  }
});
