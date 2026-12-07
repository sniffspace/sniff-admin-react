import { paging } from './paging-fixtures';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import SpaceLogsPage from '@/modules/spaces/SpaceLogsPage';
import { AuthProvider } from '@/context/AuthContext';

/* Space logs (the old admin's page, owner 30 Nov 2026): the site log's space entries, the space
   linked, an uncounted total shown as "N+", and the filters reaching the server. */
const ROWS = [
  { id: 9001, when: '2026-11-02 09:15:00', kind: 'Space Updated', summary: 'Sarah updated Big Yard space', changed: 'hourrate, name', device: 'iOS', who: { id: 501, name: 'Sarah', role: 'Host' }, space: { id: 565, number: 3000565, name: 'Big Yard' } },
  { id: 9000, when: null, kind: 'Space Deleted', summary: '', changed: '', device: '', who: { id: null, name: '', role: '' }, space: { id: null, number: null, name: '' } },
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
      : path.startsWith('/spaces/logs')
        ? { success: '1', message: '', data: { rows, total: rows.length, pagination: paging(1, 25, rows.length, rows.length), page: 1, per_page: 25, total_pages: 2, notice: null } }
        : { success: '1', message: '', data: {} };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const mount = () => {
  const router = createMemoryRouter([{ path: '/spaces/logs', element: <SpaceLogsPage /> }, { path: '*', element: <p>elsewhere</p> }], { initialEntries: ['/spaces/logs'] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
};

describe('Space logs', () => {
  it('shows each entry with its space linked, what changed, who did it, and the exact matching total', async () => {
    mount();
    const row = (await screen.findByText('Sarah updated Big Yard space')).closest('tr') as HTMLElement;
    expect(within(row).getByRole('link', { name: 'Big Yard' })).toHaveAttribute('href', '/spaces/565');
    expect(within(row).getByText('Log reference 3000565')).toBeInTheDocument();
    expect(within(row).getByText('Changed: hourrate, name')).toBeInTheDocument();
    expect(within(row).getByText('02/11/2026')).toBeInTheDocument();
    expect(screen.getByText('Space Deleted')).toBeInTheDocument();
    expect(screen.getByText(/Showing 1–2 of 2/)).toBeInTheDocument();
  });

  it('a filter reaches the server', async () => {
    mount();
    await screen.findByText('Sarah updated Big Yard space');
    await userEvent.click(screen.getByRole('button', { name: 'Filters' }));
    await userEvent.type(screen.getByLabelText('Space number'), '1099');
    await waitFor(() => expect(calls.some((c) => /\/spaces\/logs\?.*space_no=1099/.test(c))).toBe(true));
  });
});
