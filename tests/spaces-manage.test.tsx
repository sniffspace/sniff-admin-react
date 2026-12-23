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

const SPACE = {
  id: 565, space_no: 10565, name: 'Big Yard', host_id: 501, host_name: "Sarah O'Brien", host_email: 'sarah@example.com', host_identity: 'ok', suburb: 'Perth', state: 'WA', postcode: '6000',
  price_cents: 1500, extra_dog_cents: 500, dogs_included: 2, max_dogs: 4, max_hours: 3, status: 'live', status_label: 'Live', rating: 4.5, reviews: 2,
  created: '2026-09-02T10:00:00.000Z', live_since: null, host_mobile: '0412345678', host_account_type: 'both', status_reason: 'Guests can find and book this space.', address: '1 Big St',
  latitude: null, longitude: null, size: null, size_unit: '', fencing: '', fence_type: '', fence_height: '', dog_sizes: [], short_description: '', description: '', access_instructions: '',
  booking_instructions: '', activities: [], amenities: [], things_to_consider: [], other_pets: '', people_on_property: '', contactless_entry: false, gap_between_bookings: null,
  advance_booking_hours: null, youtube_link: '', photos: [], updated: null, completed: null,
};
const record = (over: Record<string, unknown> = {}) => ({
  space: { ...SPACE, ...over },
  calendar: { has_row: true, weekly: [], first_available_date: null, special_dates: [] },
  bookings: { upcoming: 0, cancelled: 0, completed: 3, other: 0 },
  notice: null,
});
const person = (id: number, name: string) => ({ id, name });
const REVIEW = (o: Record<string, unknown>) => ({
  id: 9, kind: 'space', kind_label: 'Guest about a space', rating: 4.5, text: 'Great space\nLoved it', text_has_markup: false, anonymous: true, visible: true,
  created: '2026-10-06T13:36:06.000Z', reviewer: { ...person(700, 'Donna Evans'), role: 'Guest' }, about: { kind: 'space', id: 565, name: 'Big Yard' },
  host: person(501, "Sarah O'Brien"), guest: person(700, 'Donna Evans'), space: person(565, 'Big Yard'), booking: { id: 46999, code: '500290', date: '2026-10-05' }, ...o,
});
const REVIEWS = {
  about: 'space',
  rows: [REVIEW({}), REVIEW({ id: 8, reviewer: { ...person(701, 'Paula Tran'), role: 'Guest' }, anonymous: false, rating: 2, text: '', booking: { id: 1, code: null, date: null }, created: null, visible: false })],
  total: 2, page: 1, per_page: 20, total_pages: 1,
  summary: { all: 2, shown: 1, hidden: 1, rating: 4.5, sides: { space: 2, guests: 3 }, stored_rating: 4.5, stored_reviews: 1 },
  notice: null,
};
const HOST_SIDE = {
  ...REVIEWS,
  about: 'guests',
  rows: [
    REVIEW({ id: 20, kind: 'guest', kind_label: 'Host about a guest', reviewer: { ...person(501, "Sarah O'Brien"), role: 'Host' }, about: { kind: 'guest', id: 700, name: 'Donna Evans' }, text: 'Polite guest' }),
    REVIEW({ id: 21, kind: 'dog', kind_label: 'Host about a dog', reviewer: { ...person(501, "Sarah O'Brien"), role: 'Host' }, about: { kind: 'dog', id: 33, name: 'Rex' }, text: 'Good boy' }),
  ],
};
const HISTORY = {
  source: 'app', total: 1, page: 1, per_page: 20, total_pages: 1, notice: null,
  actions: [{ value: 'DEACTIVATE', label: 'Switched off' }, { value: 'UPDATE', label: 'Edited' }],
  rows: [
    {
      id: 77, when: '2026-10-24T05:00:00.000Z', action: 'DEACTIVATE', action_label: 'Switched off', who: { id: 1641, name: 'Proof Admin', role: 'Admin' }, summary: 'Switched off by an admin: "Big Yard"',
      changes: [
        { field: 'isactive', label: 'Switched on', from: 'Yes', to: 'No' },
        { field: 'working_hours.Sunday', label: 'Sunday', from: '7:00 AM to 5:30 PM', to: '9:00 AM to 5:00 PM' },
        { field: 'name', label: 'Name', from: 'Big Yard', to: 'Big Yard Bondi' },
        { field: 'activities', label: 'Activities', from: 'Chase', to: 'Chase, Fetch', from_list: ['Chase'], to_list: ['Chase', 'Fetch'] },
      ],
    },
  ],
};

type Handler = (method: string, path: string, body: unknown) => { status?: number; body: unknown } | undefined;
let calls: { method: string; path: string; body: unknown }[];
let handler: Handler;
const ok = (data: unknown) => ({ body: { success: '1', message: 'ok', type: 'ok', data } });
const refuse = (status: number, message: string, data: unknown = null) => ({ status, body: { success: '0', message, type: 'refused', data } });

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
      const custom = handler(method, path, body);
      let answer = custom;
      if (!answer) {
        if (path === '/auth/me') answer = ok(session.user);
        else if (path === '/spaces/565') answer = ok(record());
        else if (path.startsWith('/spaces/565/reviews') && path.includes('about=guests')) answer = ok(HOST_SIDE);
        else if (path.startsWith('/spaces/565/reviews')) answer = ok(REVIEWS);
        else if (path.startsWith('/spaces/565/history')) answer = ok(HISTORY);
        else if (/^\/spaces(\?|$)/.test(path)) answer = ok({ rows: [], total: 0, page: 1, per_page: 25, total_pages: 1, notice: null });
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

const ALL: Permission[] = ['spaces.view', 'spaces.edit', 'spaces.delete', 'customers.view'];
function mount(path: string, permissions: Permission[] = ALL) {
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
const writes = () => calls.filter((c) => c.method !== 'GET');

describe('Switching a space on and off', () => {
  it('a viewer sees no switch and no delete', async () => {
    mount('/spaces/565', ['spaces.view']);
    expect(await screen.findByRole('heading', { name: 'Big Yard' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch off' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('switch off asks first, sends exactly { active: false }, and Cancel sends nothing', async () => {
    handler = (m, p) => (m === 'PATCH' && p === '/spaces/565/status' ? ok({ changed: true, isactive: 0, warnings: [] }) : undefined);
    mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'Switch off' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Nothing is sent to the host.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(writes()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Switch off' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'PATCH', path: '/spaces/565/status', body: { active: false } }]));
    expect(await screen.findByText('Big Yard is switched off')).toBeInTheDocument();
  });

  it("the server's refusal (upcoming bookings) is shown in its own words", async () => {
    handler = (m) => (m === 'PATCH' ? refuse(409, "This space has 3 upcoming bookings, so it can't be switched off. Wait until they are completed or cancelled.", { upcoming: 3 }) : undefined);
    mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'Switch off' }));
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Switch off' }));
    expect(await screen.findByText(/3 upcoming bookings, so it can't be switched off/)).toBeInTheDocument();
  });

  it('a switched-off space offers Switch on', async () => {
    handler = (m, p) =>
      p === '/spaces/565' ? ok(record({ status: 'inactive', status_label: 'Switched off' })) : m === 'PATCH' ? ok({ changed: true, isactive: 1, went_live: true, warnings: [] }) : undefined;
    mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('No space alert is sent about it');
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Switch on' }));
    await waitFor(() => expect(writes()[0]?.body).toEqual({ active: true }));
    expect(await screen.findByText('It went live for the first time.')).toBeInTheDocument();
  });
});

describe('Deleting a space', () => {
  it('upcoming bookings block it: the reason shows and Delete stays disabled', async () => {
    handler = (_m, p) => (p === '/spaces/565/deletion' ? ok({ id: 565, space_no: 10565, name: 'Big Yard', upcoming_bookings: 2, past_bookings: 5, photos: 3, can_delete: false }) : undefined);
    mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('This space cannot be deleted yet')).toBeInTheDocument();
    expect(screen.getByText(/It has 2 upcoming bookings/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete space' })).toBeDisabled();
    expect(screen.queryByLabelText(/to confirm/)).toBeNull();
  });

  it('typing DELETE enables it; it sends { confirm: "DELETE" } and goes back to the list', async () => {
    handler = (m, p) =>
      p === '/spaces/565/deletion'
        ? ok({ id: 565, space_no: 10565, name: 'Big Yard', upcoming_bookings: 0, past_bookings: 5, photos: 3, can_delete: true })
        : m === 'POST' && p === '/spaces/565/delete'
          ? ok({ id: 565, photos_removed: 3, photos_note: null, warnings: [] })
          : undefined;
    const router = mount('/spaces/565');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Its 3 photos stored for the host are removed/)).toBeInTheDocument();
    expect(screen.getByText(/Its 5 past bookings/)).toBeInTheDocument();
    const go = screen.getByRole('button', { name: 'Delete space' });
    expect(go).toBeDisabled();
    const input = screen.getByLabelText(/to confirm/);
    await userEvent.type(input, 'delete');
    expect(go).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, 'DELETE');
    expect(go).toBeEnabled();
    await userEvent.click(go);
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: '/spaces/565/delete', body: { confirm: 'DELETE' } }]));
    await waitFor(() => expect(router.state.location.pathname).toBe('/spaces'));
    expect(await screen.findByText('Big Yard is deleted')).toBeInTheDocument();
  });
});

describe('Reviews tab', () => {
  it('shows the rating guests see, real names, Sydney dates as stored, anonymous and hidden badges; without reviews.edit no buttons', async () => {
    mount('/spaces/565?tab=reviews', ['spaces.view', 'customers.view']);
    expect(await screen.findByText('Donna Evans')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Donna Evans' })).toHaveAttribute('href', '/customers/700');
    expect(screen.getByText('Anonymous to others')).toBeInTheDocument();
    const hiddenOne = screen.getByText('Paula Tran').closest('li')!;
    expect(within(hiddenOne).getByText('Hidden')).toBeInTheDocument();
    expect(screen.getByText(/06\/10\/2026, 1:36 pm · booking #500290/)).toBeInTheDocument();
    expect(screen.getByText('No written review.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'View review' })[0]).toHaveAttribute('href', '/reviews/9');
    expect(document.body.textContent).not.toContain('***');
  });

  it('switches to what the host wrote about guests and dogs', async () => {
    mount('/spaces/565?tab=reviews');
    await screen.findByText('Donna Evans');
    await userEvent.click(screen.getByRole('radio', { name: /This host about guests and dogs/ }));
    expect(await screen.findByText('Polite guest')).toBeInTheDocument();
    expect(screen.getByText('About a guest')).toBeInTheDocument();
    expect(screen.getByText('About a dog')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/spaces/565/reviews?about=guests&page=1&per_page=25&visibility=all')).toBe(true);
  });

  it('the filter asks the server for hidden reviews only', async () => {
    mount('/spaces/565?tab=reviews');
    await screen.findByText('Donna Evans');
    await userEvent.click(screen.getByRole('radio', { name: 'Hidden' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/spaces/565/reviews?about=space&page=1&per_page=25&visibility=hidden')).toBe(true));
  });

  it('hiding (reviews.edit): the reason is checked (no < >), then sent trimmed through the space; the toast gives the new rating', async () => {
    handler = (m, p) => (m === 'PATCH' && p === '/spaces/565/reviews/9' ? ok({ changed: true, visible: false, avg_rating: 0, total_review: 0, warnings: [] }) : undefined);
    mount('/spaces/565?tab=reviews', [...ALL, 'reviews.edit']);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Hide' }))[0]!);
    const reason = screen.getByLabelText(/Reason/);
    await userEvent.type(reason, 'Contains <b>');
    await userEvent.click(screen.getByRole('button', { name: 'Hide review' }));
    expect(screen.getByText('The reason can’t contain < or >.')).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    await userEvent.clear(reason);
    await userEvent.type(reason, '  Spam  ');
    await userEvent.click(screen.getByRole('button', { name: 'Hide review' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'PATCH', path: '/spaces/565/reviews/9', body: { visible: false, reason: 'Spam' } }]));
    expect(await screen.findByText('The space’s rating is now empty (no shown reviews).')).toBeInTheDocument();
  });

  it('showing a hidden review again sends visible: true and no empty reason', async () => {
    handler = (m) => (m === 'PATCH' ? ok({ changed: true, visible: true, avg_rating: 3.3, total_review: 2, warnings: [] }) : undefined);
    mount('/spaces/565?tab=reviews', [...ALL, 'reviews.edit']);
    await userEvent.click(await screen.findByRole('button', { name: 'Show again' }));
    await userEvent.click(screen.getByRole('button', { name: 'Show review' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'PATCH', path: '/spaces/565/reviews/8', body: { visible: true } }]));
    expect(await screen.findByText('The space’s rating is now 3.3 from 2 reviews.')).toBeInTheDocument();
  });

  it('deleting needs DELETE typed and goes through the space; Edit links back to this tab', async () => {
    handler = (m, p) => (m === 'POST' && p === '/spaces/565/reviews/9/delete' ? ok({ deleted: true, avg_rating: 2, total_review: 1, warnings: [] }) : undefined);
    mount('/spaces/565?tab=reviews', [...ALL, 'reviews.edit']);
    await screen.findByText('Donna Evans');
    const card = screen.getByText('Great space', { exact: false }).closest('li')!;
    expect(within(card).getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/reviews/9/edit?back=%2Fspaces%2F565%3Ftab%3Dreviews');
    await userEvent.click(within(screen.getByText('Great space', { exact: false }).closest('li')!).getByRole('button', { name: 'Delete' }));
    const go = screen.getByRole('button', { name: 'Delete review' });
    expect(go).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/to confirm/), 'DELETE');
    await userEvent.click(go);
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: '/spaces/565/reviews/9/delete', body: { confirm: 'DELETE' } }]));
    expect(await screen.findByText('The space’s rating is now 2.0 from 1 review.')).toBeInTheDocument();
  });
});

describe('History tab', () => {
  it('shows who did what and what changed, field by field; the old site log is not offered', async () => {
    mount('/spaces/565?tab=history');
    expect(await screen.findByText('Proof Admin')).toBeInTheDocument();
    expect(screen.getAllByText('Switched off').length).toBeGreaterThan(0);
    const table = screen.getByRole('table', { name: 'What changed' });
    expect(within(table).getByRole('rowheader', { name: 'Switched on' })).toBeInTheDocument();
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Field', 'Before', 'After']);
    /* What went and what came are marked as in the review before a save. */
    expect(within(table).getByText('Yes').tagName).toBe('DEL');
    expect(within(table).getByText('No').tagName).toBe('INS');
    /* A time is one value; only written text is marked word by word. */
    expect(within(table).getByText('9:00 AM to 5:00 PM').tagName).toBe('INS');
    expect(within(table).getByText('Bondi').tagName).toBe('INS');
    const lists = within(within(table).getByRole('row', { name: /^Activities/ })).getAllByRole('listitem');
    expect(lists.map((li) => [li.textContent, li.querySelector('ins') !== null])).toEqual([['Chase', false], ['Chase', false], ['Fetch', true]]);
    expect(within(table).queryByRole('button')).toBeNull();
    expect(calls.some((c) => c.path.includes('source=old_site'))).toBe(false);
    /* Owner, 30 Nov 2026: "history me se Old site log nikal do". */
    expect(screen.queryByRole('radio', { name: 'Old site log' })).toBeNull();
    expect(screen.queryByText('Old site log')).toBeNull();
  });

  it('the kind-of-change filter reaches the server', async () => {
    mount('/spaces/565?tab=history');
    await screen.findByText('Proof Admin');
    await userEvent.selectOptions(screen.getByLabelText('Kind of change'), 'UPDATE');
    await waitFor(() => expect(calls.some((c) => c.path === '/spaces/565/history?source=app&page=1&per_page=25&action=UPDATE')).toBe(true));
  });
});
