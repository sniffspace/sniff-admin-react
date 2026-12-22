import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BuilderCanvas } from '../src/modules/builder/BuilderCanvas';
import { builderApi, type Catalogue } from '../src/modules/builder/api';
import { readDraft, writeDraft } from '../src/modules/builder/draftCopy';
import type { BuilderContent } from '../src/modules/builder/layers';

const fields = { text: { kind: 'text', label: 'Text', max: 300, required: true } };
const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  heading: { label: 'Heading', holds: false, versions: [1], fields },
  text: { label: 'Text', holds: false, versions: [1], fields },
};
const button = (name: string) => screen.getByRole('button', { name });
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const stored = () => readDraft<BuilderContent>(7, 'page:park');

/**
 * Builds one editable paragraph with its page heading.
 *
 * @param text - The paragraph identifying the revision.
 * @returns An editable page fixture.
 */
function documentOf(text: string): BuilderContent {
  return { sections: [{ id: 'first', type: 'section', v: 1, blocks: [
    { id: 'title', type: 'heading', v: 1, props: { text: 'Creekside park', level: 1 } },
    { id: 'intro', type: 'text', v: 1, props: { text } },
  ] }] };
}

/**
 * Opens the same revision again after a browser restart.
 *
 * @returns Controls for closing the editor.
 */
function openEditor() {
  const router = createMemoryRouter([{ path: '/', element: <BuilderCanvas pageKey="park" pageName="Creekside park"
    marker="1.4" canPublish catalogue={catalogue} initial={documentOf('Latest saved copy')} /> }]);
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions: ['builder.view', 'builder.edit'] }));
  vi.spyOn(builderApi, 'markEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'stopEditing').mockResolvedValue(undefined);
  vi.spyOn(builderApi, 'editingNow').mockRejectedValue(new Error('No other editors'));
  vi.spyOn(builderApi, 'save').mockResolvedValue({ draft_token: '1.5' });
  vi.spyOn(builderApi, 'publish').mockResolvedValue({ version: 2 });
  writeDraft(7, 'page:park', '1.1', documentOf('Older local copy'));
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

it('keeps a recovered older copy local through reconnect and reopening until an explicit save', async () => {
  const first = openEditor();
  fireEvent.click(button('Restore my changes'));
  await advance(5000);
  expect(builderApi.save).not.toHaveBeenCalled();
  expect(stored()?.marker).toBe('1.1');
  expect(screen.getByText(/Automatic saving is paused/)).toBeInTheDocument();
  const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  fireEvent(window, new Event('offline'));
  expect(screen.getByText(/offline/i)).toBeInTheDocument();
  connection.mockReturnValue(true);
  fireEvent(window, new Event('online'));
  await advance(30000);
  expect(builderApi.save).not.toHaveBeenCalled();
  first.unmount();
  openEditor();
  expect(screen.getByText(/saved again since then/)).toBeInTheDocument();
  fireEvent.click(button('Restore my changes'));
  fireEvent.click(button('Save draft'));
  await advance(0);
  expect(builderApi.save).toHaveBeenCalledExactlyOnceWith('park', '1.4', documentOf('Older local copy'));
  expect(stored()).toBeNull();
  expect(screen.queryByText(/Automatic saving is paused/)).toBeNull();
  fireEvent.click(button('Undo'));
  await advance(5000);
  expect(builderApi.save).toHaveBeenLastCalledWith('park', '1.5', documentOf('Latest saved copy'));
});

it('does not lose the warning when undo and redo bring the old revision back', async () => {
  openEditor();
  fireEvent.click(button('Restore my changes'));
  fireEvent.click(button('Undo'));
  expect(screen.queryByText(/Automatic saving is paused/)).toBeNull();
  fireEvent.click(button('Redo'));
  await advance(5000);
  expect(builderApi.save).not.toHaveBeenCalled();
  expect(stored()?.marker).toBe('1.1');
});

it('keeps automatic saving for a matching revision', async () => {
  writeDraft(7, 'page:park', '1.4', documentOf('Same revision'));
  openEditor();
  fireEvent.click(button('Restore my changes'));
  await advance(4999);
  expect(builderApi.save).not.toHaveBeenCalled();
  await advance(1);
  expect(builderApi.save).toHaveBeenCalledExactlyOnceWith('park', '1.4', documentOf('Same revision'));
  expect(stored()).toBeNull();
});

it.each(['Restore my changes', 'Discard my changes'])('keeps keyboard focus in the editor after %s', async name => {
  openEditor();
  const choice = button(name);
  choice.focus();
  fireEvent.click(choice);
  await advance(0);
  expect(button('Save draft')).toHaveFocus();
});

it('never approves different content from the one checked while the server was busy', async () => {
  type Check = Awaited<ReturnType<typeof builderApi.publishCheck>>;
  let finish!: (result: Check) => void;
  const pending = new Promise<Check>(resolve => { finish = resolve; });
  vi.spyOn(builderApi, 'publishCheck').mockReturnValue(pending);
  openEditor();
  fireEvent.click(button('Discard my changes'));
  const paragraph = within(screen.getByRole('region', { name: 'Layers' })).getByText('Latest saved copy').closest('button')!;
  fireEvent.click(paragraph);
  const input = screen.getByRole('textbox', { name: 'Text' });
  fireEvent.click(button('Publish'));
  expect(builderApi.publishCheck).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: 'Different words' } });
  await act(async () => finish({ links: [], seo: { title: true, description: true, same_title: [] } }));
  expect(screen.queryByText('Publish Creekside park?')).toBeNull();
  expect(screen.getByText(/changed during the check/i)).toBeInTheDocument();
  expect(builderApi.publish).not.toHaveBeenCalled();
});
