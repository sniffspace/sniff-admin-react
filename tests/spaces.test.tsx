import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import SpacesPage from '@/modules/spaces/SpacesPage';
import SpaceDetailPage from '@/modules/spaces/SpaceDetailPage';
import type { Permission } from '@/types';

const ROW = {
  id: 565, space_no: 10565, name: 'Big Yard', host_id: 501, host_name: "Sarah O'Brien", host_email: 'sarah@example.com', host_identity: 'ok', suburb: 'Perth', state: 'WA', postcode: '6000',
  price_cents: 1500, extra_dog_cents: 500, dogs_included: 2, max_dogs: 4, max_hours: 3, status: 'live', status_label: 'Live', rating: 4.5, reviews: 2,
  created: '2026-09-02T10:00:00.000Z', live_since: null,
};
const DRAFT = { ...ROW, id: 566, name: '', status: 'draft', status_label: 'Draft', rating: null, reviews: 0, host_email: null, host_identity: 'missing' };
const RECORD = {
  space: {
    ...ROW, host_mobile: '0412345678', host_account_type: 'both', status_reason: 'Guests can find and book this space.', address: '1 Big St', latitude: -31.95, longitude: 115.86, size: 2, size_unit: 'Acre(s)',
    fencing: 'Fully Fenced', fence_type: 'Wire', fence_height: '4ft high', dog_sizes: ['Small (2-7kg)'], short_description: 'Lovely', description: 'Line one<br>Line two', access_instructions: '', booking_instructions: '',
    activities: ['Fetch'], amenities: [], things_to_consider: ['Other dogs nearby'], other_pets: '', people_on_property: '', contactless_entry: true, gap_between_bookings: 30, advance_booking_hours: null,
    youtube_link: '', photos: ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'], updated: null, completed: null,
  },
  calendar: { has_row: true, weekly: [{ day: 'Monday', open: true, times: [{ from: '09:30 AM', to: '04:30 PM' }] }, { day: 'Tuesday', open: false, times: [] }], first_available_date: null, special_dates: [] },
  bookings: { upcoming: 2, cancelled: 0, completed: 7, other: 0 },
  notice: null,
};

let calls: string[];
beforeEach(() => {
  calls = [];
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      calls.push(path);
      let data: unknown = {};
      if (path === '/auth/me') data = session.user;
      else if (/^\/spaces(\?|$)/.test(path)) data = { rows: [ROW, DRAFT], total: 2, page: 1, per_page: 25, total_pages: 1, notice: null };
      else if (path === '/spaces/565') data = RECORD;
      else if (path === '/spaces/999') return new Response(JSON.stringify({ success: '0', message: 'That space does not exist.', type: 'not_found', data: null }), { status: 404, headers: { 'content-type': 'application/json' } });
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(path: string, permissions: Permission[] = ['spaces.view', 'spaces.export', 'customers.view']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/spaces', element: <SpacesPage /> },
      { path: '/spaces/:id', element: <SpaceDetailPage /> },
    ],
    { initialEntries: [path] },
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}

describe('Spaces list', () => {
  it('shows each space with its status, price, host (real email) and links', async () => {
    mount('/spaces');
    expect(await screen.findByText('Big Yard')).toBeInTheDocument();
    expect(screen.getByText('No name yet')).toBeInTheDocument();
    // The colour key above the table names the same words (3 Dec 2026), so the badges are read inside the table.
    const table = screen.getByRole('table');
    expect(within(table).getByText('Live')).toBeInTheDocument();
    expect(within(table).getByText('Draft')).toBeInTheDocument();
    expect(screen.getAllByText('$15.00')).toHaveLength(2);
    expect(screen.getByText('sarah@example.com')).toBeInTheDocument();
    expect(screen.getByText('Not in the sign-in service')).toBeInTheDocument();
    expect(screen.getByText('4.5 ★ (2)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Big Yard/ })).toHaveAttribute('href', '/spaces/565');
    expect(screen.getAllByRole('link', { name: /Sarah O'Brien/ })[0]).toHaveAttribute('href', '/customers/501');
    expect(document.body.textContent).not.toContain('***');
    for (const name of ['ID', 'Space', 'Host', 'Status', 'Per hour', 'Max dogs', 'Rating', 'Created', 'Went live']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument(); // every column header can sort
    }
  });

  it('filters, sort and search in the address reach the server unchanged', async () => {
    mount('/spaces?status=live&status=no_calendar&state=NSW&price_min=10&price_max=20&dogs_min=3&created_from=2026-01-01&sort=price_cents&order=asc&q=yard');
    await screen.findByText('Big Yard');
    const params = new URLSearchParams(calls.find((c) => c.startsWith('/spaces?'))!.split('?')[1]);
    expect(params.getAll('status')).toEqual(['live', 'no_calendar']);
    expect(params.get('state')).toBe('NSW');
    expect(params.get('price_min')).toBe('10');
    expect(params.get('price_max')).toBe('20');
    expect(params.get('dogs_min')).toBe('3');
    expect(params.get('created_from')).toBe('2026-01-01');
    expect(params.get('sort')).toBe('price_cents');
    expect(params.get('search')).toBe('yard');
  });

  it('ticking one status box keeps it ticked and filters by it', async () => {
    const router = mount('/spaces');
    await screen.findByText('Big Yard');
    await userEvent.click(screen.getByRole('button', { name: /Filters/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Draft' }));
    expect(screen.getByRole('checkbox', { name: 'Draft' })).toBeChecked();
    expect(router.state.location.search).toContain('status=draft');
  });

  it('no export button without spaces.export', async () => {
    mount('/spaces', ['spaces.view']);
    await screen.findByText('Big Yard');
    expect(screen.queryByRole('button', { name: /Export CSV/ })).toBeNull();
  });
});

describe('Space record', () => {
  it('shows why guests can find it, photos, details, the week, prices and bookings', async () => {
    mount('/spaces/565');
    expect(await screen.findByRole('heading', { name: 'Big Yard' })).toBeInTheDocument();
    expect(screen.getByText('Guests can find and book this space.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^View photo \d of 2$/ })).toHaveLength(2);
    expect(screen.getByText('2 Acre(s)')).toBeInTheDocument();
    expect(screen.getByText('Fully Fenced · Wire · 4ft high')).toBeInTheDocument();
    expect(screen.getByText('09:30 AM–04:30 PM')).toBeInTheDocument();
    expect(screen.getByText('Closed')).toBeInTheDocument();
    expect(screen.getByText('$5.00')).toBeInTheDocument();
    expect(screen.getByText('30 min')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '0412 345 678' })).toBeInTheDocument();
    expect(screen.getByText(/Line one\s+Line two/)).toBeInTheDocument();
    expect(screen.queryByText(/<br>/)).toBeNull();
  });

  it('an unknown or bad id is a plain message', async () => {
    mount('/spaces/999');
    expect(await screen.findByText('That space does not exist.')).toBeInTheDocument();
  });

  it('a bad id in the address never calls the server', async () => {
    mount('/spaces/abc');
    expect(await screen.findByText('That space does not exist.')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.startsWith('/spaces/'))).toBe(false));
  });
});

describe('Photo viewer', () => {
  it('opens on click like the app: the photo whole, counter, next / previous, thumbnails, Escape closes', async () => {
    mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'View photo 2 of 2' }));
    const viewer = screen.getByRole('dialog', { name: 'Big Yard photos' });
    expect(viewer).toHaveTextContent('2 / 2');
    expect(screen.getByRole('img', { name: 'Big Yard, 2 of 2' })).toHaveAttribute('src', 'https://cdn.example/b.jpg');
    await userEvent.click(screen.getByRole('button', { name: 'Next photo' }));
    expect(viewer).toHaveTextContent('1 / 2');
    await userEvent.keyboard('{ArrowLeft}');
    expect(viewer).toHaveTextContent('2 / 2');
    await userEvent.click(screen.getByRole('button', { name: 'View Big Yard photo 1 of 2' }));
    expect(screen.getByRole('img', { name: 'Big Yard, 1 of 2' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Big Yard photos' })).toBeNull();
  });
});
