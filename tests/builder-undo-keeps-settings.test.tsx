import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '@/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '@/modules/builder/api';

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: {
    text: { label: 'the text', kind: 'text', max: 300, required: true },
    level: { label: 'the heading level', kind: 'int', min: 1, max: 6 },
  } },
  rich_text: { label: 'Rich text', holds: false, versions: [1], fields: { html: { label: 'the text', kind: 'rich' } } },
};
const initial = () => ({ sections: [{ id: 'one', type: 'section', v: 1, blocks: [
  { id: 'title', type: 'heading', v: 1, props: { text: 'Garden', level: 1 } },
  { id: 'words', type: 'rich_text', v: 1, advanced: { label: 'Opening times' }, props: { html: '<p>Open daily</p>' } },
] }] });

/**
 * Opens the block editor on a small page.
 *
 * @returns The Layers panel, to choose a block from.
 */
function open() {
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" catalogue={catalogue} initial={initial()} /> }]);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
  return within(screen.getByRole('region', { name: 'Layers' }));
}
// The formatted text editor has Undo and Redo buttons of its own, for its own words.
const bar = () => within(screen.getByRole('group', { name: 'Page editing tools' }));
const undo = () => bar().getByRole('button', { name: 'Undo' });
const redo = () => bar().getByRole('button', { name: 'Redo' });

beforeEach(() => {
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('Offline fixture'));
});
afterEach(() => vi.restoreAllMocks());

it('keeps the block settings open, with the restored value, when a change is undone and redone', () => {
  const layers = open();
  fireEvent.click(layers.getByText('Garden'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Heading level' }), { target: { value: '2' } });
  fireEvent.click(undo());
  expect(screen.getByRole('dialog', { name: 'Heading settings' })).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Heading level' })).toHaveValue('1');
  fireEvent.click(redo());
  expect(screen.getByRole('dialog', { name: 'Heading settings' })).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Heading level' })).toHaveValue('2');
});

it('shows the restored words in the formatted text editor after Undo, never the words that were undone', () => {
  const layers = open();
  fireEvent.click(layers.getByText('Opening times'));
  const box = screen.getByRole('textbox', { name: 'Text' }) as HTMLElement & { editor: { commands: { setContent: (html: string, options: { emitUpdate: boolean }) => boolean } } };
  act(() => { box.editor.commands.setContent('<p>Closed on Mondays</p>', { emitUpdate: true }); });
  expect(undo()).toBeEnabled();
  fireEvent.click(undo());
  expect(screen.getByRole('dialog', { name: 'Rich text settings' })).toBeVisible();
  // The editor keeps its own copy of the words, so it has to be drawn again from the restored page.
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveTextContent('Open daily');
  expect(screen.getAllByRole('textbox', { name: 'Text' })).toHaveLength(1);
  fireEvent.click(redo());
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveTextContent('Closed on Mondays');
});

it('keeps the chosen settings tab across Undo', () => {
  const layers = open();
  fireEvent.click(layers.getByText('Garden'));
  fireEvent.change(screen.getByRole('combobox', { name: 'Heading level' }), { target: { value: '3' } });
  const tabs = within(screen.getByRole('group', { name: 'Settings categories' }));
  fireEvent.click(tabs.getByRole('button', { name: 'Advanced' }));
  fireEvent.click(undo());
  expect(within(screen.getByRole('group', { name: 'Settings categories' })).getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-pressed', 'true');
});

it('closes the settings when Undo takes the chosen block off the page', () => {
  const layers = open();
  fireEvent.click(layers.getByRole('button', { name: 'Actions for Garden' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
  expect(layers.getAllByText('Garden')).toHaveLength(2);
  fireEvent.click(layers.getAllByText('Garden')[1]!);
  expect(screen.getByRole('dialog', { name: 'Heading settings' })).toBeVisible();
  fireEvent.click(undo());
  expect(layers.getAllByText('Garden')).toHaveLength(1);
  expect(screen.queryByRole('dialog', { name: 'Heading settings' })).toBeNull();
});
