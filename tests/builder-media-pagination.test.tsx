import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { MediaGallery, MediaRights } from '@/modules/builder/MediaGallery';
import { http } from '@/lib/http';
import { PER_PAGE_OPTIONS } from '@/types';

const image = { id: 1, url: '/example.webp', title: 'Quiet garden', width: 640, height: 480, alt_text: 'A garden' };
const choices = new Set<number>(PER_PAGE_OPTIONS);
afterEach(() => { vi.restoreAllMocks(); });

/**
 * Displays the real gallery inside a query cache with retries under test control.
 * @returns The picture selection spy.
 */
function mountGallery() {
  const select = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}><MediaRights.Provider value={{ edit: true, publish: true }}>
    <MediaGallery choose={select} />
  </MediaRights.Provider></QueryClientProvider>);
  return select;
}

test('the media tab uses a valid size and resets paging on an updated search or bin selection', async () => {
  const get = vi.spyOn(http, 'get').mockImplementation(async (_url, options) => {
    if (!choices.has(Number(options?.params?.per_page))) throw new Error('Rows per page must be one of 10, 25, 50, 100.');
    const page = Number(options?.params?.page);
    return { rows: [{ ...image, id: page, title: 'Garden on page ' + page }], total: 11, total_pages: 2 };
  });
  const select = mountGallery();
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(choices.has(Number(get.mock.calls[0]?.[1]?.params?.per_page))).toBe(true);
  expect(await screen.findByText('Garden on page 1')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Garden on page 2')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Use picture' }));
  expect(select).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  fireEvent.change(screen.getByLabelText('Search pictures'), { target: { value: '  GArden  ' } });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith('/builder/media', expect.objectContaining({
    params: expect.objectContaining({ search: 'GArden', per_page: 10, page: 1, type: 'picture', state: 'active' }),
  })));
  expect(await screen.findByText('Garden on page 1')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Show bin' }));
  expect(await screen.findByRole('button', { name: 'Restore' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Use picture' })).toBeNull();
  expect(get).toHaveBeenLastCalledWith('/builder/media', expect.objectContaining({
    params: expect.objectContaining({ per_page: 10, page: 1, state: 'hidden' }),
  }));
});

test('an unavailable gallery has an inline retry and cannot display the empty state as a successful result', async () => {
  const get = vi.spyOn(http, 'get').mockRejectedValueOnce(new Error('Temporarily unavailable'))
    .mockResolvedValue({ rows: [image], total: 1, total_pages: 1 });
  mountGallery();
  expect(await screen.findByRole('alert')).toHaveTextContent('Temporarily unavailable');
  expect(screen.queryByText('No matching pictures.')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Quiet garden')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(get).toHaveBeenCalledTimes(2);
});
