import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import type { BuilderContent } from '../src/modules/builder/layers';
import { ApiError } from '../src/lib/http';

const words = { text: { label: 'the text', kind: 'text', max: 300, required: true } };
const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields: words },
  text: { label: 'Text', holds: false, versions: [1], fields: words },
};
const page = (): BuilderContent => ({ sections: [
  { id: 'one', type: 'section', v: 1, blocks: [{ id: 'h', type: 'heading', v: 1, props: { text: 'Quiet park', level: 1 } }, { id: 'p', type: 'text', v: 1, props: { text: 'Creek path' } }] },
  { id: 'two', type: 'section', v: 1, blocks: [{ id: 'q', type: 'text', v: 1, props: { text: 'Opening hours' } }] },
] });
const layers = () => screen.getByRole('region', { name: 'Layers' });
const row = (words: string) => within(layers()).getByText(words).closest('button')!;
const shown = (words: string) => within(layers()).queryAllByText(words).length;
const undo = () => screen.getByRole('button', { name: 'Undo' });

/** Opens the editor on the sample page and returns a way to close it again. */
function open(props: Partial<Parameters<typeof BuilderCanvas>[0]> = {}) {
  const router = createMemoryRouter([
    { path: '/edit', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" canPublish canSaveTemplate catalogue={catalogue} initial={page()} {...props} /> },
    { path: '*', element: <p>Elsewhere</p> },
  ], { initialEntries: ['/edit'] });
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit'] }));
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('not needed'));
});
afterEach(() => vi.restoreAllMocks());

it('undoes a typed sentence in one step and still reaches the block deleted before it', async () => {
  const user = userEvent.setup();
  open();
  await user.click(within(layers()).getByRole('button', { name: 'Actions for Opening hours' }));
  await user.click(screen.getByRole('menuitem', { name: 'Delete block' }));
  await user.click(row('Creek path'));
  // Runner stalls are not typing pauses. The timing tests cover the real 750 ms boundary.
  const typingClock = vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  await user.type(screen.getByRole('textbox', { name: 'Text' }), ' that follows the water down to the far gate and back');
  typingClock.mockRestore();
  await user.keyboard('{Escape}');
  await user.click(undo());
  expect(shown('Creek path')).toBe(1);
  await user.click(undo());
  expect(shown('Opening hours')).toBe(1);
  expect(undo()).toBeDisabled();
});

it('removes, duplicates, copies and pastes the chosen layer from the keyboard', async () => {
  const user = userEvent.setup();
  open();
  await user.click(row('Creek path'));
  await user.keyboard('{Control>}d{/Control}');
  expect(shown('Creek path')).toBe(2);
  await user.keyboard('{Control>}c{/Control}{Delete}');
  expect(shown('Creek path')).toBe(1);
  await user.click(row('Opening hours'));
  await user.keyboard('{Control>}v{/Control}');
  expect(shown('Creek path')).toBe(2);
  await user.keyboard('{Control>}x{/Control}');
  expect(shown('Creek path')).toBe(1);
});

it('leaves the keys alone while somebody types in a field', async () => {
  const user = userEvent.setup();
  open();
  await user.click(row('Creek path'));
  const field = screen.getByRole('textbox', { name: 'Text' });
  await user.click(field);
  await user.keyboard('{Delete}{Control>}d{/Control}');
  expect(within(layers()).getAllByRole('listitem')).toHaveLength(5);
});

it('offers the work back after the browser closes without saving', async () => {
  const user = userEvent.setup();
  const first = open();
  await user.click(within(layers()).getByRole('button', { name: 'Actions for Opening hours' }));
  await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
  first.unmount();
  open();
  expect(shown('Opening hours')).toBe(1);
  await user.click(screen.getByRole('button', { name: 'Restore my changes' }));
  expect(shown('Opening hours')).toBe(2);
  expect(screen.queryByRole('button', { name: 'Restore my changes' })).toBeNull();
  await user.click(undo());
  expect(shown('Opening hours')).toBe(1);
});

it('warns when the page was saved by somebody after the recovered work began', async () => {
  const user = userEvent.setup();
  const first = open();
  await user.click(within(layers()).getByRole('button', { name: 'Actions for Opening hours' }));
  await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
  first.unmount();
  open({ marker: '1.4' });
  expect(screen.getByText(/saved again since then/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Discard my changes' }));
  expect(localStorage.getItem('sniff-admin-draft:7:page:park')).toBeNull();
});

it('keeps no copy after a save and after the admin chooses to leave', async () => {
  const user = userEvent.setup();
  vi.spyOn(builderApi, 'save').mockResolvedValue({ draft_token: '1.2' });
  const first = open();
  await user.click(row('Creek path'));
  await user.keyboard('{Delete}');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  // Saving keeps the editor open, as it does for the original pages.
  expect(await screen.findByText(/^Draft saved/, { selector: '[role=status]' })).toBeInTheDocument();
  expect(screen.queryByText('Elsewhere')).toBeNull();
  first.unmount();
  expect(Object.keys(localStorage).filter(key => key.startsWith('sniff-admin-draft'))).toEqual([]);
  open();
  await user.click(row('Creek path'));
  await user.keyboard('{Delete}');
  await user.click(screen.getByRole('link', { name: 'Back to pages' }));
  await user.click(screen.getByRole('button', { name: 'Leave' }));
  await screen.findByText('Elsewhere');
  expect(Object.keys(localStorage).filter(key => key.startsWith('sniff-admin-draft'))).toEqual([]);
});

it('says when the connection is lost and when it returns', () => {
  open();
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => { window.dispatchEvent(new Event('offline')); });
  expect(screen.getByText(/You are offline/)).toBeInTheDocument();
  online.mockReturnValue(true);
  act(() => { window.dispatchEvent(new Event('online')); });
  expect(screen.queryByText(/You are offline/)).toBeNull();
});

it('lists every block a save refuses and opens the one chosen', async () => {
  const user = userEvent.setup();
  vi.spyOn(builderApi, 'save').mockRejectedValue(new ApiError('Heading: no', 400, 'blocks_invalid', { data: { errors: [
    { path: 'sections[0].blocks[0].props.text', message: 'Heading: too long' }, { path: 'sections[1].blocks[0].props.text', message: 'Text: not allowed' }] } }));
  open();
  await user.click(row('Creek path'));
  await user.keyboard('{Delete}');
  await user.click(screen.getByRole('button', { name: 'Save draft' }));
  await user.click(await screen.findByRole('button', { name: 'Text: not allowed' }));
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Opening hours');
});

it('stops an unfinished page before publishing and says what to finish', async () => {
  const user = userEvent.setup();
  const publish = vi.spyOn(builderApi, 'publish');
  const initial = page();
  initial.sections[1]!.blocks![0]!.props = {};
  open({ initial });
  await user.click(screen.getByRole('button', { name: 'Publish' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Text: enter the text.' }));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(publish).not.toHaveBeenCalled();
});

it('shows advice in the publish question without blocking it', async () => {
  const user = userEvent.setup();
  const initial = page();
  initial.sections[0]!.blocks![0]!.props = { text: 'Our favorite park', level: 2 };
  open({ initial });
  await user.click(screen.getByRole('button', { name: 'Publish' }));
  const dialog = screen.getByRole('alertdialog');
  expect(dialog).toHaveTextContent('no main heading');
  expect(dialog).toHaveTextContent('"favourite"');
  expect(within(dialog).getByRole('button', { name: 'Publish' })).toBeEnabled();
});

it('says when another admin has the same page open', async () => {
  vi.spyOn(builderApi, 'editingNow').mockResolvedValue({ by: 12, since: '2026-12-15 10:00:00' });
  open();
  expect(await screen.findByText(/Another admin is editing this page/)).toBeInTheDocument();
  await waitFor(() => expect(builderApi.markEditing).toHaveBeenCalledWith('page', 'park'));
});

it('marks where a dragged layer will land', () => {
  open();
  const target = row('Quiet park').closest('div')!;
  target.getBoundingClientRect = () => ({ top: 100, height: 40, bottom: 140, left: 0, right: 200, width: 200, x: 0, y: 100, toJSON: () => ({}) });
  const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' };
  fireEvent.dragStart(row('Opening hours').closest('li')!, { dataTransfer });
  // jsdom drops the pointer position from drag events, so it is set by hand.
  const over = createEvent.dragOver(target, { dataTransfer });
  Object.defineProperty(over, 'clientY', { value: 135 });
  fireEvent(target, over);
  expect(target).toHaveAttribute('data-drop', 'after');
  const drop = createEvent.drop(target, { dataTransfer });
  Object.defineProperty(drop, 'clientY', { value: 135 });
  fireEvent(target, drop);
  expect(target).not.toHaveAttribute('data-drop');
  expect(within(layers()).getAllByText(/Quiet park|Opening hours|Creek path/).map(item => item.textContent)).toEqual(['Quiet park', 'Opening hours', 'Creek path']);
});
