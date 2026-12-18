import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { http } from '@/lib/http';
import { BrochureEditor, BrochureList } from '@/modules/app-pages/BrochureEditor';
import { useBrochures } from '@/modules/app-pages/brochures';

const entry = { id: 5, title: 'Existing', image: '', download_url: 'old.pdf', file_size: '1', revision: 'v1' };
const archived = { ...entry, revision: 'v2' };
const refresh = vi.fn();

afterEach(() => { vi.restoreAllMocks(); refresh.mockReset(); });

/**
 * Mounts only the catalogue surface and its own modal.
 * @returns Layer actions backed by the current query cache.
 */
function Shelf() {
  const list = useBrochures(true);
  const [id, setId] = useState<number | null>(null);
  return <>
    <button onClick={() => setId(0)}>Add brochure</button>
    <BrochureList list={list} open={setId} disabled={false} />
    {id !== null && <BrochureEditor id={id} list={list} close={() => setId(null)} refresh={refresh} />}
  </>;
}

/**
 * Starts each test with one live brochure and no external requests.
 * @returns Isolated HTTP mocks.
 */
function mount() {
  vi.spyOn(http, 'get').mockResolvedValue({ rows: [entry], archived: [] });
  const post = vi.spyOn(http, 'post').mockResolvedValue({ id: 6, rows: [entry], archived: [] });
  const put = vi.spyOn(http, 'put').mockResolvedValueOnce({ id: 5, rows: [], archived: [archived] })
    .mockResolvedValueOnce({ id: 5, rows: [entry], archived: [] });
  render(<QueryClientProvider client={new QueryClient()}><Shelf /></QueryClientProvider>);
  return { post, put };
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const click = async (name: string | RegExp) => fireEvent.click(await button(name));

it('uploads exactly one reviewed file, shows progress and does not send a client size or URL', async () => {
  const { post } = mount();
  await click('Add brochure');
  fireEvent.change(screen.getByRole('textbox', { name: 'Brochure title' }), { target: { value: 'New' } });
  const pdf = new File(['%PDF-1.4'], 'guide.pdf', { type: 'application/pdf' });
  fireEvent.change(screen.getByLabelText('Upload PDF'), { target: { files: [pdf] } });
  expect(screen.queryByRole('textbox', { name: 'PDF address' })).toBeNull();
  await click('Review brochure');
  expect(post).not.toHaveBeenCalled();
  let finish!: () => void;
  post.mockImplementationOnce((_url, _body, options) => {
    options?.onUploadProgress?.(47);
    return new Promise(resolve => { finish = () => resolve({ rows: [entry], archived: [] }); });
  });
  const publish = await button('Publish brochure');
  fireEvent.click(publish);
  fireEvent.click(publish);
  expect(await screen.findByRole('progressbar')).toHaveAttribute('value', '47');
  expect(post).toHaveBeenCalledTimes(1);
  const form = post.mock.calls[0]![1] as FormData;
  expect(form.get('file')).toBe(pdf);
  expect(form.get('title')).toBe('New');
  expect(form.has('download_url')).toBe(false);
  expect(form.has('file_size')).toBe(false);
  finish();
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
});

it('rejects an unsupported file, allows reverting to an address and never uploads on cancel', async () => {
  const { post } = mount();
  await click('Add brochure');
  const input = screen.getByLabelText('Upload PDF');
  fireEvent.change(input, { target: { files: [new File(['data'], 'file.pdf', { type: 'text/html' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent(/PDF/);
  fireEvent.change(input, { target: { files: [new File(['data'], 'other.pdf', { type: 'application/pdf' })] } });
  await click('Remove selected PDF');
  expect(screen.getByRole('textbox', { name: 'PDF address' })).toBeVisible();
  await click('Cancel');
  expect(post).not.toHaveBeenCalled();
});

it('requires confirmation, preserves the hidden entry across cache updates and restores its latest revision', async () => {
  const { put } = mount();
  await click(/Edit brochure.*Existing/);
  await click('Archive brochure');
  expect(put).not.toHaveBeenCalled();
  await click('Cancel');
  expect(put).not.toHaveBeenCalled();
  await click('Archive brochure');
  await click('Confirm archive');
  await click(/Restore brochure.*Existing/);
  expect(put).toHaveBeenCalledExactlyOnceWith('/pages/brochure/items/5/visibility', { archived: true, revision: 'v1' }, { quiet: true });
  expect(screen.queryByRole('button', { name: /Edit brochure.*Existing/ })).toBeNull();
  await click('Confirm restore');
  expect(await button(/Edit brochure.*Existing/)).toBeVisible();
  expect(put).toHaveBeenLastCalledWith('/pages/brochure/items/5/visibility', { archived: false, revision: 'v2' }, { quiet: true });
  expect(refresh).toHaveBeenCalledTimes(2);
});
