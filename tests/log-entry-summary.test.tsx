import { expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LogDetailPage from '@/modules/logs/LogDetailPage';
import { logApi, type LogEntry } from '@/modules/logs/api';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => <div>Access</div> }));

/**
 * Opens one event with a simulated, permission-scoped API response.
 *
 * @param options - Differences for each event state.
 * @returns The query client and router for navigation tests.
 */
function openEntry(options: Partial<LogEntry> = {}) {
  const answer = {
    id: 21, kind: 'Booking', title: 'Update failed', summary: 'A change of time was requested.',
    family_label: 'Booking', identity_revealed: true, who: { id: null, label: 'The system' },
    call: { method: 'PATCH', path: '/api/booking/update', status: '422 Not valid', tone: 'danger', outcome: 'Failed',
      took: '17 ms', message: 'That time is no longer available.' },
    diagnosis: { explanation: 'The server rejected this request.', report: 'Activity log #21' },
    sections: [{ key: 'request', title: 'What was sent', facts: [], groups: [
      { title: 'Fields sent', rows: [{ name: 'time', value: '14:15', state: '' }] },
    ] }], raw: [{ key: 'after', title: 'Stored response', text: 'Screened copy', json: false }],
    ...options,
  } as LogEntry;
  vi.spyOn(logApi, 'one').mockResolvedValue(answer);
  const router = createMemoryRouter([{ path: '/system/logs/:id', element: <LogDetailPage /> }], { initialEntries: ['/system/logs/21'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return { client, router };
}

it('shows the recorded reason and next check before request data without inferring the cause', async () => {
  openEntry();
  const outcome = await screen.findByRole('region', { name: 'Event summary' });
  expect(within(outcome).getByText('That time is no longer available.')).toBeVisible();
  expect(within(outcome).getByText(/Check the submitted fields/i)).toBeVisible();
  const toggle = screen.getByText('Technical details');
  expect(toggle.closest('details')).not.toHaveAttribute('open');
  fireEvent.click(toggle);
  expect(screen.getByText('14:15')).toBeVisible();
  expect(screen.getByText('Stored response').closest('details')).not.toHaveAttribute('open');
});

it('hides technical information and the server message when access is locked', async () => {
  openEntry({ identity_revealed: false });
  expect(await screen.findByText('Update failed')).toBeVisible();
  expect(screen.queryByText('That time is no longer available.')).toBeNull();
  expect(screen.queryByText('Technical details')).toBeNull();
  expect(screen.queryByText('14:15')).toBeNull();
});

it('avoids repeating the event title as a second summary or message', async () => {
  openEntry({ title: 'That time is no longer available.', summary: 'That time is no longer available.' });
  expect(await screen.findByRole('heading', { level: 1 })).toBeVisible();
  expect(screen.getAllByText('That time is no longer available.')).toHaveLength(1);
});

it('keeps a comparison and friendly field names in the main view', async () => {
  openEntry({ call: null, title: 'Updated', sections: [
    { key: 'changes', title: 'What changed', description: 'Changes first.', changed_count: 1, facts: [], groups: [],
      compare: [{ name: 'booking_status', before: 'Pending', after: 'Confirmed', before_state: '', after_state: '', changed: true }] },
  ] });
  const changes = await screen.findByRole('table', { name: 'Before and after values' });
  expect(within(changes).getByText('Booking status')).toBeVisible();
  expect(within(changes).getByText('Pending')).toBeVisible();
  expect(within(changes).getByText('Confirmed')).toBeVisible();
});
