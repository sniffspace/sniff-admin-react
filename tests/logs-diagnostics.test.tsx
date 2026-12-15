import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogDetailPage from '@/modules/logs/LogDetailPage';
import { logApi, type LogEntry } from '@/modules/logs/api';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => <div>Identity access</div> }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * Opens the read-only event screen with an isolated response.
 *
 * @param answer - API response for the test.
 * @returns The rendered event page.
 */
function openLog(answer: Promise<LogEntry>) {
  vi.spyOn(logApi, 'one').mockReturnValue(answer);
  const router = createMemoryRouter([{ path: '/system/logs/:id', element: <LogDetailPage /> }], { initialEntries: ['/system/logs/41'] });
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <RouterProvider router={router} />
  </QueryClientProvider>);
}

it('reserves the event heading, diagnostic and fact cards without displaying invented numbers', () => {
  const { container } = openLog(new Promise<LogEntry>(() => {}));
  expect(container.querySelector('[data-skeleton="log-entry"]')).not.toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Opening the log entry');
  expect(container.textContent).not.toMatch(/\d/);
});

it('copies only the server diagnostic, links to the comparison and filters by changed fields', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  openLog(Promise.resolve({
    id: 41, kind: 'booking_update', family: 'booking', family_label: 'Booking', title: 'Booking updated',
    summary: 'Private details', who: { id: null, label: 'A person', sign_in: 'private@example.test' },
    diagnosis: { explanation: '1 changed field in the recorded comparison.', report: 'Activity log #41\nBooking\nCompleted' },
    identity_revealed: true,
    sections: [{ key: 'changes', title: 'What changed', description: 'Changes.', facts: [], groups: [],
      changed_count: 1, cut: true, compare: [
        { name: 'fee', before: '0', after: '20', changed: true, before_state: '', after_state: '' },
        { name: 'region', before: 'NSW', after: 'NSW', changed: false, before_state: '', after_state: '' },
      ] }],
    raw: [{ key: 'after', title: 'After', json: false, text: 'Personal information' }],
  } as unknown as LogEntry));
  expect(await screen.findByText('1 changed field in the recorded comparison.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'What changed' })).toHaveAttribute('href', '#log-changes');
  expect(screen.getByText(/Partial comparison/i)).toBeVisible();
  const toggle = screen.getByRole('button', { name: 'Changes only' });
  fireEvent.click(toggle);
  expect(screen.queryByText('region')).toBeNull();
  expect(screen.getByText('fee')).toBeVisible();
  fireEvent.click(toggle);
  expect(screen.getByText('region')).toBeVisible();
  const copy = screen.getByRole('button', { name: 'Copy diagnostic' });
  fireEvent.click(copy);
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('Activity log #41\nBooking\nCompleted'));
  expect(screen.queryAllByRole('button', { name: /^Copy/ })).toHaveLength(1);
});
