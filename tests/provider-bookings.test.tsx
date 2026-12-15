import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { AdminRouter } from '@/app/AdminRouter';
import { session } from '@/lib/session';
import { ProviderBookings } from '@/modules/finance/ProviderBookings';

afterEach(() => { vi.unstubAllGlobals(); session.clear(); });

it('preserves mixed-case booking searches, date and sync filters, and shows partial coverage without exposing raw replies', async () => {
  const ui = userEvent.setup();
  session.set('fixture', { id: 2, name: 'Admin', email: 'admin@example.org', role: { id: 1, name: 'Admin' }, permissions: ['finance.view', 'bookings.view'], avatar: 'A' });
  const requests: URL[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const request = new URL(url, 'http://localhost');
    requests.push(request);
    const data = request.pathname.endsWith('/me') ? session.user : {
      rows: [{ id: 14, booking_id: '50093B', booking_date: '2026-12-01', provider: 'stripe', paid_cents: 1234, fee_cents: 34,
        net_cents: 1200, sync_status: 'synced', sync_at: '2026-12-02T01:15:00.000Z', response: { status: 'succeeded', currency: 'AUD', http_status: 200, secret: 'redacted-field' } }],
      page: 1, per_page: 25, total: 2, total_pages: 1, summary: { synced: 1, paid_cents: 1234, fee_cents: 34, net_cents: 1200 },
    };
    return Response.json({ success: '1', type: 'ok', message: 'OK', data });
  }));
  const url = '/finance/ss-bank?provider=stripe&date_from=2026-12-01&date_to=2026-12-02&sync_status=synced&q=50093b';
  const router = createMemoryRouter([{ path: '/finance/ss-bank', element: <ProviderBookings /> }], { initialEntries: [url] });
  render(<QueryClientProvider client={new QueryClient()}><AuthProvider><AdminRouter router={router} /></AuthProvider></QueryClientProvider>);
  expect(await screen.findByRole('link', { name: '#50093B' })).toHaveAttribute('href', '/bookings/14');
  const call = requests.find(x => x.pathname.endsWith('/provider-bookings'))!;
  expect(Object.fromEntries(call.searchParams)).toMatchObject({ search: '50093b', provider: 'stripe', sync_status: 'synced', date_from: '2026-12-01', date_to: '2026-12-02' });
  expect(screen.getAllByText('$12.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('$0.34').length).toBeGreaterThan(0);
  await ui.click(screen.getByRole('button', { name: /Provider response for 50093B/i }));
  expect(screen.getByRole('dialog')).toHaveTextContent('succeeded');
  expect(screen.getByRole('dialog')).not.toHaveTextContent('redacted-field');
  expect(screen.getByRole('dialog').querySelector('time')).toHaveAttribute('datetime', '2026-12-02T01:15:00.000Z');
  await ui.keyboard('{Escape}');
  await ui.click(screen.getByRole('button', { name: 'Clear all' }));
  await waitFor(() => expect(router.state.location.search).toEqual(''));
  expect(await screen.findByRole('link', { name: '#50093B' })).toBeVisible();
});
