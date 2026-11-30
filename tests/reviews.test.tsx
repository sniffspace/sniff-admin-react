import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import ReviewsPage from '@/modules/reviews/ReviewsPage';
import ReviewDetailPage from '@/modules/reviews/ReviewDetailPage';
import ReviewEditPage from '@/modules/reviews/ReviewEditPage';
import type { Permission } from '@/types';

const person = (id: number, name: string) => ({ id, name });
const REVIEW = (o: Record<string, unknown> = {}) => ({
  id: 9, kind: 'space', kind_label: 'Guest about a space', rating: 4.5, text: 'Great space', text_has_markup: false, anonymous: false, visible: true,
  created: '2026-10-06T13:36:06.000Z', reviewer: { ...person(700, 'Donna Evans'), role: 'Guest' }, about: { kind: 'space', id: 565, name: 'Big Yard' },
  host: person(501, "Sarah O'Brien"), guest: person(700, 'Donna Evans'), space: person(565, 'Big Yard'), booking: { id: 46999, code: '500290', date: '2026-10-05' }, ...o,
});
const ROWS = [
  REVIEW(),
  REVIEW({ id: 20, kind: 'guest', kind_label: 'Host about a guest', reviewer: { ...person(501, "Sarah O'Brien"), role: 'Host' }, about: { kind: 'guest', id: 700, name: 'Donna Evans' }, text: 'Polite guest', visible: false }),
  REVIEW({ id: 21, kind: 'dog', kind_label: 'Host about a dog', reviewer: { ...person(501, "Sarah O'Brien"), role: 'Host' }, about: { kind: 'dog', id: 33, name: 'Rex' }, text: '' }),
];
const LIST = { rows: ROWS, total: 3, page: 1, per_page: 25, total_pages: 1, summary: { all: 7709, shown: 7700, hidden: 9, kinds: { space: 4069, guest: 0, dog: 3640 }, rating: 4.9 }, notice: null };

type Handler = (method: string, path: string, body: unknown) => { status?: number; body: unknown } | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown) => ({ body: { success: '1', message: 'ok', type: 'ok', data } });

beforeEach(() => {
  calls = [];
  handler = () => undefined;
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const method = (init?.method || 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body });
      let answer = handler(method, path, body);
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (/^\/reviews(\?|$)/.test(path)) answer = ok(LIST);
        else if (path === '/reviews/9') answer = ok({ review: REVIEW(), target: { avg_rating: 4.5, total_review: 12 }, notice: null });
        else if (path === '/reviews/20') answer = ok({ review: ROWS[1], target: null, notice: null });
        else answer = ok({});
      }
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

const ALL: Permission[] = ['reviews.view', 'reviews.edit', 'spaces.view', 'customers.view'];
function mount(path: string, permissions: Permission[] = ALL) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/reviews', element: <ReviewsPage /> },
      { path: '/reviews/:id', element: <ReviewDetailPage /> },
      { path: '/reviews/:id/edit', element: <ReviewEditPage /> },
      { path: '/spaces/:id', element: <p>Space page</p> },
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
const writes = () => calls.filter((c) => c.method !== 'GET');

describe('Reviews list', () => {
  it('shows all three kinds both ways round, with links, Sydney dates as stored and counts on the kind tabs', async () => {
    mount('/reviews');
    expect(await screen.findByText('Great space')).toBeInTheDocument();
    expect(screen.getByText('About a space')).toBeInTheDocument();
    expect(screen.getByText('About a guest')).toBeInTheDocument();
    expect(screen.getByText('About a dog')).toBeInTheDocument();
    expect(screen.getByText('Stars only')).toBeInTheDocument();
    /* the time sits under the date on its own line (ERP density, 26 Nov 2026) */
    expect(screen.getAllByText('06/10/2026').length).toBe(3);
    expect(screen.getAllByText('1:36 pm').length).toBe(3);
    expect(screen.getByRole('link', { name: /Big Yard/ })).toHaveAttribute('href', '/spaces/565');
    expect(within(screen.getByRole('radio', { name: /Guests about spaces/ })).getByText('4,069')).toBeInTheDocument();
    expect(within(screen.getByRole('radio', { name: /Hosts about dogs/ })).getByText('3,640')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('***');
  });

  it('a kind tab, the filters, search and sort reach the server unchanged', async () => {
    mount('/reviews?status=hidden&rating_min=1&rating_max=2&created_from=2026-01-01&created_to=2026-01-31&booking=500290&q=friendly&sort=rating&order=asc');
    await screen.findByText('Great space');
    const first = calls.find((c) => c.path.startsWith('/reviews?'))!.path;
    for (const part of ['status=hidden', 'rating_min=1', 'rating_max=2', 'created_from=2026-01-01', 'created_to=2026-01-31', 'booking=500290', 'search=friendly', 'sort=rating', 'order=asc']) {
      expect(first).toContain(part);
    }
    await userEvent.click(screen.getByRole('radio', { name: /Hosts about guests/ }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('kind=guest'))).toBe(true));
  });

  it('every sortable header has its arrow', async () => {
    mount('/reviews');
    await screen.findByText('Great space');
    for (const name of ['ID', 'Written', 'Stars']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });
});

describe('Review record', () => {
  it('shows who wrote it about what, the booking and the rating it counts towards; actions need reviews.edit', async () => {
    mount('/reviews/9', ['reviews.view']);
    expect(await screen.findByRole('heading', { name: 'Review 9' })).toBeInTheDocument();
    /* The booking number opens the booking (owner, 30 Nov 2026). */
    expect(screen.getByRole('link', { name: '#500290' })).toHaveAttribute('href', expect.stringMatching(/^\/bookings\/\d+$/));
    expect(screen.getByText(/12 shown reviews/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('a review of a guest has no rating', async () => {
    mount('/reviews/20');
    expect(await screen.findByText('Reviews of guests have no rating.')).toBeInTheDocument();
  });

  it('delete from the record goes back to the list', async () => {
    handler = (m, p) => (m === 'POST' && p === '/reviews/9/delete' ? ok({ deleted: true, avg_rating: 4.4, total_review: 11, warnings: [] }) : undefined);
    const router = mount('/reviews/9');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await userEvent.type(screen.getByLabelText(/to confirm/), 'DELETE');
    await userEvent.click(screen.getByRole('button', { name: 'Delete review' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: '/reviews/9/delete', body: { confirm: 'DELETE' } }]));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews'));
  });
});

describe('Editing a review', () => {
  it('the app rules are checked before sending; Save sends exactly the form and returns to the record', async () => {
    handler = (m, p) => (m === 'PUT' && p === '/reviews/9' ? ok({ changed: true, avg_rating: 4, total_review: 12, warnings: [] }) : undefined);
    const router = mount('/reviews/9/edit');
    const text = await screen.findByLabelText('Written review');
    await userEvent.clear(text);
    await userEvent.type(text, 'Ask the SniffSpace team');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('“SniffSpace” is not allowed here. Please use different wording.')).toBeInTheDocument();
    await userEvent.clear(text);
    await userEvent.type(text, 'Nice <b>');
    expect(screen.getByText('The review can’t contain < or >.')).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    await userEvent.clear(text);
    await userEvent.type(text, '  Good yard, friendly host  ');
    await userEvent.click(screen.getByRole('radio', { name: '3.5 stars' }));
    expect(screen.queryByRole('checkbox', { name: /Show it as anonymous/ })).toBeNull();
    await userEvent.type(screen.getByLabelText('Reason (optional)'), 'Guest asked by email');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(writes()).toEqual([{ method: 'PUT', path: '/reviews/9', body: { rating: 3.5, text: 'Good yard, friendly host', reason: 'Guest asked by email' } }]),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews/9'));
    expect(await screen.findByText('The space’s rating is now 4.0 from 12 reviews.')).toBeInTheDocument();
  });

  it('started from a space, Save goes back to that space’s reviews; an outside address is never followed', async () => {
    handler = (m) => (m === 'PUT' ? ok({ changed: true, avg_rating: 4, total_review: 12, warnings: [] }) : undefined);
    const router = mount('/reviews/9/edit?back=%2Fspaces%2F565%3Ftab%3Dreviews');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/spaces/565'));
    expect(router.state.location.search).toBe('?tab=reviews');
  });

  it('a back address from outside the admin is ignored', async () => {
    handler = (m) => (m === 'PUT' ? ok({ changed: false, avg_rating: null, total_review: null, warnings: [] }) : undefined);
    const router = mount('/reviews/9/edit?back=https%3A%2F%2Fevil.example');
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reviews/9'));
  });
});
