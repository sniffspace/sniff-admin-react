import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import GuestBookingsPage from '@/modules/bookings/GuestBookingsPage';
import { AuthProvider } from '@/context/AuthContext';

/* The guest booking list (the old admin's page, owner 30 Nov 2026): guests ranked by bookings,
   masked names, the count opening that guest's bookings, and the search reaching the server. */
const ROWS = [
  { id: 700, firstname: 'Donna', lastname: 'E****', account_no: '20286', state: 'NSW', postcode: '2000', joined: '2025-03-04 10:00:00', total_bookings: 1234 },
  { id: 701, firstname: 'Ubed', lastname: 'N**', account_no: '', state: '', postcode: '', joined: null, total_bookings: 3 },
];
let calls: string[];
let rows: typeof ROWS;

beforeEach(() => {
  calls = [];
  rows = ROWS;
  localStorage.setItem('sniff-admin-token', 't');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator', permissions: ['*'] }));
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input).replace(/^.*\/api/, '');
    calls.push(path);
    const body = path.startsWith('/auth/me')
      ? { success: '1', message: '', data: { user: { id: 1, firstname: 'A', lastname: 'B', email: 'a@b.c', role: 'Administrator' }, permissions: ['*'] } }
      : path.startsWith('/bookings/guests')
        ? { success: '1', message: '', data: { rows, total: rows.length, page: 1, per_page: 25, total_pages: 1 } }
        : { success: '1', message: '', data: {} };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = () => {
  const router = createMemoryRouter([{ path: '/bookings/guests', element: <GuestBookingsPage /> }, { path: '*', element: <p>elsewhere</p> }], { initialEntries: ['/bookings/guests'] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
};

describe('Guest booking list', () => {
  it('shows each guest with a masked surname, and the count opens that guest’s bookings', async () => {
    mount();
    const row = (await screen.findByText('Donna E****')).closest('tr') as HTMLElement;
    expect(within(row).getByText('20286')).toBeInTheDocument();
    expect(within(row).getByText('04/03/2025')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: '1,234 bookings - open them' })).toHaveAttribute('href', '/bookings?guest_id=700');
    expect(screen.getByText('Ubed N**')).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith('/bookings/guests'))).toBe(true);
  });

  it('the search reaches the server, and an empty answer says so', async () => {
    mount();
    await screen.findByText('Donna E****');
    rows = [];
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search guests' }), 'zed');
    await waitFor(() => expect(calls.some((c) => /\/bookings\/guests\?.*search=zed/.test(c))).toBe(true));
    expect(await screen.findByText('No results match these filters')).toBeInTheDocument();
  });
});
