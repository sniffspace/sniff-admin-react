// The editor saves the open draft to the server by itself (design 12.1): 5 seconds after the last change.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import type { BuilderContent } from '../src/modules/builder/layers';
import { ApiError } from '../src/lib/http';
import { toast } from '../src/hooks/useToast';

const words = { text: { label: 'the text', kind: 'text', max: 300, required: true } };
const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  text: { label: 'Text', holds: false, versions: [1], fields: words },
};
const page = (): BuilderContent => ({ sections: [{ id: 'one', type: 'section', v: 1, blocks: [{ id: 'p', type: 'text', v: 1, props: { text: 'Creek path' } }] }] });
const save = vi.spyOn(builderApi, 'save');
let online = true;

/** Opens the editor and chooses the one text block. */
function open(props: Partial<Parameters<typeof BuilderCanvas>[0]> = {}) {
  const router = createMemoryRouter([{ path: '/edit', element: <BuilderCanvas pageKey="park" pageName="Park" marker="1.1" canPublish catalogue={catalogue} initial={page()} {...props} /> }, { path: '*', element: <p>Elsewhere</p> }], { initialEntries: ['/edit'] });
  const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /></QueryClientProvider>);
  fireEvent.click(within(screen.getByRole('region', { name: 'Layers' })).getByText('Creek path').closest('button')!);
  return view;
}
const write = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'Text' }), { target: { value } });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const connect = (value: boolean) => act(() => { online = value; window.dispatchEvent(new Event(value ? 'online' : 'offline')); });
const sent = (call: number) => save.mock.calls[call]![2].sections[0]!.blocks![0]!.props!.text;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-16T00:00:00Z') });
  online = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit'] }));
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('not needed'));
  vi.spyOn(builderApi, 'publishCheck').mockResolvedValue({ links: [], seo: { title: true, description: true, same_title: [] } });
  let revision = 1;
  save.mockReset().mockImplementation(async () => ({ draft_token: `1.${++revision}` }));
});
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

it('sends nothing when the page is only opened', async () => {
  open();
  await pass(60_000);
  expect(save).not.toHaveBeenCalled();
});

it('saves once, 5 seconds after the last change, and the editor stays open', async () => {
  open();
  write('Creek path one');
  await pass(4000);
  write('Creek path two');
  await pass(4999);
  expect(save).not.toHaveBeenCalled();
  await pass(1);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0]!.slice(0, 2)).toEqual(['park', '1.1']);
  expect(sent(0)).toBe('Creek path two');
  expect(screen.queryByText('Elsewhere')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Creek path two');
  expect(screen.getByText(/Draft saved at/)).toBeInTheDocument();
  await pass(60_000);
  expect(save).toHaveBeenCalledTimes(1);
});

it('uses the new revision for the next save, and Undo still works across a save', async () => {
  open();
  write('Creek path one');
  await pass(5000);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await pass(5000);
  expect(save.mock.calls.map(call => call[1])).toEqual(['1.1', '1.2']);
  expect(sent(1)).toBe('Creek path');
});

it('keeps typing made during a save and sends it with the next one', async () => {
  let finish!: (value: { draft_token: string }) => void;
  save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  open();
  write('Creek path one');
  await pass(5000);
  write('Creek path two');
  await pass(20_000);
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => finish({ draft_token: '1.7' }));
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Creek path two');
  expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  await pass(5000);
  expect(save.mock.calls[1]![1]).toBe('1.7');
  expect(sent(1)).toBe('Creek path two');
});

it('waits for a running autosave before Save draft and Publish, so they never clash with it', async () => {
  let finish!: (value: { draft_token: string }) => void;
  save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  open();
  write('Creek path one');
  await pass(5000);
  write('Creek path two');
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await pass(0);
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => finish({ draft_token: '1.7' }));
  await pass(0);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]![1]).toBe('1.7');
});

it('stays in the editor after Save draft, with the words typed while it was running', async () => {
  let finish!: (value: { draft_token: string }) => void;
  save.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  open();
  write('Creek path one');
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await pass(0);
  // A slow connection: the admin keeps typing, and Undo still works.
  write('Creek path one, then the lake');
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Creek path one, then the lake');
  await act(async () => finish({ draft_token: '1.7' }));
  await pass(0);
  expect(screen.queryByText('Elsewhere')).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Text' })).toHaveValue('Creek path one, then the lake');
  await pass(1000);
  expect(localStorage.getItem('sniff-admin-draft:7:page:park')).toContain('then the lake');
  // What was typed after the save began goes with the next one, on top of the first.
  await pass(4000);
  expect(sent(0)).toBe('Creek path one');
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]![1]).toBe('1.7');
  expect(sent(1)).toBe('Creek path one, then the lake');
});

it('holds the save while offline and sends it when the connection is back', async () => {
  open();
  connect(false);
  write('Creek path one');
  await pass(60_000);
  expect(save).not.toHaveBeenCalled();
  connect(true);
  await pass(5000);
  expect(save).toHaveBeenCalledTimes(1);
});

it('says when the server could not be reached and tries again after half a minute', async () => {
  save.mockRejectedValueOnce(new ApiError('The server could not be reached.', 0, 'network'));
  open();
  write('Creek path one');
  await pass(5000);
  expect(screen.getByText('Not saved yet')).toBeInTheDocument();
  await pass(29_999);
  expect(save).toHaveBeenCalledTimes(1);
  await pass(1);
  expect(save).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/Draft saved at/)).toBeInTheDocument();
});

it('takes the message of a failed Save draft away once the draft has saved by itself', async () => {
  save.mockRejectedValueOnce(new ApiError('The server could not be reached.', 0, 'network'));
  open();
  write('Creek path one');
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  await pass(0);
  expect(screen.getByRole('alert')).toHaveTextContent('The server could not be reached.');
  await pass(5000);
  expect(save).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('The server could not be reached.')).toBeNull();
});

it('stops when someone else saved first, and shows the way out', async () => {
  save.mockRejectedValue(new ApiError('Changed', 409, 'changed'));
  open();
  write('Creek path one');
  await pass(5000);
  expect(screen.getByRole('button', { name: 'Download my layout' })).toBeInTheDocument();
  write('Creek path two');
  await pass(120_000);
  expect(save).toHaveBeenCalledTimes(1);
});

it('does not send refused content again until it changes', async () => {
  save.mockRejectedValueOnce(new ApiError('This page is too large to save.', 413, 'too_large'));
  open();
  write('Creek path one');
  await pass(5000);
  expect(screen.getByText('This page is too large to save.')).toBeInTheDocument();
  await pass(120_000);
  expect(save).toHaveBeenCalledTimes(1);
  write('Creek path two');
  await pass(5000);
  expect(save).toHaveBeenCalledTimes(2);
});

it('can publish changes that were saved by themselves after an earlier publish', async () => {
  const publish = vi.spyOn(builderApi, 'publish').mockResolvedValue({ version: 1 });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  await pass(0);
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish' }));
  await pass(0);
  expect(publish).toHaveBeenCalledWith('park', '1.1');
  // Nothing has changed since: the button says so instead of being switched off.
  const told = vi.spyOn(toast, 'info');
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  await pass(0);
  expect(told).toHaveBeenCalledWith('Nothing to publish yet', 'Change something on the page first.');
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(publish).toHaveBeenCalledTimes(1);
  write('Creek path one');
  await pass(5000);
  expect(save.mock.calls[0]![1]).toBe('none');
  fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
  await pass(0);
  expect(screen.getByRole('alertdialog')).toBeVisible();
});

it('makes the view page read the draft again after a save', async () => {
  const stale = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
  open();
  write('Creek path one');
  await pass(5000);
  expect(stale.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['builder-entry', 'park'], ['builder-history', 'page', 'park'], ['builder-pages'], ['app-pages']]);
});

it('sends nothing after the editor is closed', async () => {
  const view = open();
  write('Creek path one');
  view.unmount();
  await pass(60_000);
  expect(save).not.toHaveBeenCalled();
});
