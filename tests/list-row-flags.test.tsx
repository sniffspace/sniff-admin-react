import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import CustomersPage from '@/modules/customers/CustomersPage';
import SpacesPage from '@/modules/spaces/SpacesPage';
import ReviewsPage from '@/modules/reviews/ReviewsPage';
import { LegacyBookingHistory } from '@/modules/bookings/BookingHistory';
import { CUSTOMER_STATUS, customerStatus } from '@/modules/customers/api';
import { SPACE_STATUS, STATUS_TONE as SPACE_TONE } from '@/modules/spaces/api';
import { REVIEW_STATUS } from '@/modules/reviews/api';
import { BOOKING_LOG_STATUS, BOOKING_STATUS, bookingLogTone } from '@/modules/bookings/api';
import { DOG_STATUS, dogStatus } from '@/modules/dogs/api';
import { COUPON_STATUS } from '@/modules/coupons/api';
import { GIFT_CARD_STATUS, giftCardStatus } from '@/modules/gift-cards/api';
import { LEDGER_STATUS, PAYOUT_BANK_STATUS, payoutBankStatus } from '@/modules/finance/api';
import { INCIDENT_STATUS } from '@/modules/incidents/api';
import { MEDIA_STATUS } from '@/modules/media/api';
import { CHAT_STATUS } from '@/modules/chat/api';
import { ADMIN_STATUS } from '@/modules/access/api';
import type { Permission, StatusDef } from '@/types';

/* Owner, 3 Dec 2026: every list row carries its status colour (each status its own, meaningful colour,
   the badge's colour), the badge stays a clear pill on it, and the colour key sits in the toolbar. */

const CUSTOMER = {
  id: 501, firstname: 'Sarah', lastname: 'O****', email: 'sa****@g****.com', mobile: '04******78', identity: 'masked', state: 'WA',
  account_type: 'dog', account_label: 'Dog owner', user_type: 'personal', sign_in: 'Email code', active: '1', deleted: false,
  deletion_permanent_at: null, verified: true, flags: {}, is_2fa_enable: '0', newsletter: false, profile_completed: true,
  created_date: '2026-09-02T10:00:00.000Z', last_login_time: null,
};
const OFF = { ...CUSTOMER, id: 502, firstname: 'Tom', active: '0' };
const GONE = { ...CUSTOMER, id: 503, firstname: 'Gina', deleted: true, deletion_permanent_at: '2026-12-10T00:00:00.000Z' };
/* Deleted while switched off: still Deleted, in red. */
const GONE_OFF = { ...CUSTOMER, id: 504, firstname: 'Omar', active: '0', deleted: true };

const SPACE = {
  id: 565, space_no: 10565, name: 'Big Yard', host_id: 501, host_name: 'Sarah O****', host_email: 'sa****@g****.com', host_identity: 'masked', suburb: 'Perth',
  state: 'WA', postcode: '6000', price_cents: 1500, extra_dog_cents: 500, dogs_included: 2, max_dogs: 4, max_hours: 3, status: 'live', status_label: 'Live',
  rating: null, reviews: 0, created: '2026-09-02T10:00:00.000Z', live_since: null,
};
const DRAFT = { ...SPACE, id: 566, name: 'Draft Yard', status: 'draft', status_label: 'Draft' };
const SWITCHED_OFF = { ...SPACE, id: 567, name: 'Quiet Yard', status: 'inactive', status_label: 'Switched off' };
const NO_HOURS = { ...SPACE, id: 568, name: 'Closed Yard', status: 'no_calendar', status_label: 'No opening hours' };

const person = (id: number, name: string) => ({ id, name });
const REVIEW = (o: Record<string, unknown> = {}) => ({
  id: 9, kind: 'space', kind_label: 'Guest about a space', rating: 4.5, text: 'Great space', text_has_markup: false, anonymous: false, visible: true,
  created: '2026-10-06T13:36:06.000Z', reviewer: { ...person(700, 'Donna Evans'), role: 'Guest' }, about: { kind: 'space', id: 565, name: 'Big Yard' },
  host: person(501, 'Sarah O****'), guest: person(700, 'Donna Evans'), space: person(565, 'Big Yard'), booking: { id: 46999, code: '500290', date: '2026-10-05' }, ...o,
});
const REVIEWS = [REVIEW(), REVIEW({ id: 20, text: 'Polite guest', visible: false })];

let listRows: Record<string, unknown[]>;
beforeEach(() => {
  toast._reset();
  listRows = { customers: [CUSTOMER, OFF, GONE, GONE_OFF], spaces: [SPACE, DRAFT, SWITCHED_OFF, NO_HOURS], reviews: REVIEWS };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '');
      let data: unknown = {};
      if (path === '/auth/me') data = session.user;
      else if (path === '/customers' || path === '/spaces' || path === '/reviews') {
        const rows = listRows[path.slice(1)] ?? [];
        data = { rows, total: rows.length, page: 1, per_page: 25, total_pages: 1, notice: null, summary: { all: rows.length, shown: 1, hidden: 1, kinds: { space: 2, guest: 0, dog: 0 }, rating: 4.5 } };
      }
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

/**
 * Renders one screen signed in with the given permissions.
 *
 * @param {ReactElement} element - The screen to render.
 * @param {Permission[]} permissions - What the signed-in admin may do.
 * @returns {ReturnType<typeof render>} The rendered result.
 */
function mount(element: ReactElement, permissions: Permission[]) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/', element }], { initialEntries: ['/'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

/** The table row that holds a piece of text. */
const rowOf = (text: string) => screen.getAllByText(text)[0]?.closest('tr') as HTMLTableRowElement;
/** The colour key of the screen, and the toolbar row it must sit in (the one holding the Filters button). */
const keyOf = () => screen.findByRole('note', { name: 'What the row colours mean' });
const toolbarRow = () => screen.getByRole('button', { name: /^Filters/ }).parentElement as HTMLElement;

describe('ServerTable row colours', () => {
  type Row = { id: number; name: string; tone: 'success' | 'danger' | null };
  const rows: Row[] = [
    { id: 1, name: 'Good row', tone: 'success' },
    { id: 2, name: 'Bad row', tone: 'danger' },
    { id: 3, name: 'No status row', tone: null },
  ];
  it('gives each row its own colour, none to a row without one, and a ticked row stays ticked', async () => {
    mount(
      <ServerTable<Row>
        columns={[{ key: 'name', label: 'Name' }]}
        result={{ rows, total: 3, page: 1, per_page: 25, total_pages: 1 }}
        isLoading={false}
        error={null}
        onPage={() => {}}
        onPerPage={() => {}}
        selectable
        selectedIds={new Set([2])}
        rowTone={(r) => r.tone}
      />,
      [],
    );
    expect(await screen.findByText('Bad row')).toBeInTheDocument();
    expect(rowOf('Good row')).toHaveAttribute('data-row-tone', 'success');
    expect(rowOf('Bad row')).toHaveAttribute('data-row-tone', 'danger');
    expect(rowOf('No status row')).not.toHaveAttribute('data-row-tone');
    expect(screen.getByRole('checkbox', { name: 'Select row 2' })).toBeChecked();
  });

  it('without rowTone no row is coloured (a list with no status is unchanged)', async () => {
    mount(
      <ServerTable<{ id: number; name: string }>
        columns={[{ key: 'name', label: 'Name' }]}
        result={{ rows: [{ id: 1, name: 'Plain' }], total: 1, page: 1, per_page: 25, total_pages: 1 }}
        isLoading={false}
        error={null}
        onPage={() => {}}
        onPerPage={() => {}}
      />,
      [],
    );
    expect(await screen.findByText('Plain')).toBeInTheDocument();
    expect(rowOf('Plain')).not.toHaveAttribute('data-row-tone');
  });
});

describe('RowLegend', () => {
  it('lists each status with its colour, and tells a screen reader the colour by name', () => {
    render(<RowLegend items={[{ label: 'Live', tone: 'success' }, { label: 'Switched off', tone: 'danger' }]} />);
    const key = screen.getByRole('note', { name: 'What the row colours mean' });
    expect(key).toHaveTextContent('Row colours');
    const items = within(key).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Green: Live', 'Red: Switched off']);
    expect(items[1]?.querySelector('[data-row-tone]')).toHaveAttribute('data-row-tone', 'danger');
  });
});

/** Every list's statuses, by screen, as the colour keys show them. */
const LISTS: Record<string, readonly StatusDef[]> = {
  customers: Object.values(CUSTOMER_STATUS),
  admins: Object.values(ADMIN_STATUS),
  spaces: Object.values(SPACE_STATUS),
  reviews: Object.values(REVIEW_STATUS),
  bookings: Object.values(BOOKING_STATUS),
  bookingLog: BOOKING_LOG_STATUS,
  dogs: Object.values(DOG_STATUS),
  coupons: Object.values(COUPON_STATUS),
  giftCards: Object.values(GIFT_CARD_STATUS),
  transactions: Object.values(LEDGER_STATUS),
  payouts: Object.values(PAYOUT_BANK_STATUS),
  incidents: INCIDENT_STATUS,
  media: Object.values(MEDIA_STATUS),
  chat: Object.values(CHAT_STATUS),
};

describe('status colours are meaningful', () => {
  /* 3 Dec 2026 - the owner asked for a colour of its own for "Vaccination expired" and for "Suspended": the two dog statuses that
     shared red now have their own colours too, so no list has two statuses in one colour. */
  it('within a list every status has its own colour', () => {
    for (const [list, statuses] of Object.entries(LISTS)) {
      const byTone = new Map<string, string[]>();
      for (const s of statuses) byTone.set(s.tone, [...(byTone.get(s.tone) ?? []), s.label]);
      const shared = [...byTone.values()].filter((labels) => labels.length > 1);
      expect(shared, list).toEqual([]);
    }
  });

  it('the same word has the same colour on every screen', () => {
    const toneOf = new Map<string, Set<string>>();
    for (const statuses of Object.values(LISTS)) for (const s of statuses) toneOf.set(s.label, new Set([...(toneOf.get(s.label) ?? []), s.tone]));
    const clashes = [...toneOf.entries()].filter(([, tones]) => tones.size > 1).map(([label]) => label);
    /* The one word with two meanings: a closed incident report is resolved (green), a closed chat has
       simply ended (grey). Any other word must keep one colour everywhere. */
    expect(clashes).toEqual(['Closed']);
    expect(toneOf.get('Closed')).toEqual(new Set(['success', 'neutral']));
    expect(toneOf.get('Deactivated')).toEqual(new Set(['neutral']));
    /* A draft is blue on spaces and dogs alike; a switched-off dog is "Deactivated" like a customer or admin. */
    expect(toneOf.get('Draft')).toEqual(new Set(['info']));
    expect(toneOf.get('Inactive')).toEqual(new Set(['warning']));
    expect(toneOf.get('Hidden')).toEqual(new Set(['warning']));
    expect(toneOf.get('Upcoming')).toEqual(new Set(['info']));
  });

  it('a customer who is deleted is Deleted whatever the switch says', () => {
    expect(customerStatus({ deleted: false, active: '1' })).toEqual({ label: 'Active', tone: 'success' });
    expect(customerStatus({ deleted: false, active: '0' })).toEqual({ label: 'Deactivated', tone: 'neutral' });
    expect(customerStatus({ deleted: true, active: '1' })).toEqual({ label: 'Deleted', tone: 'danger' });
    expect(customerStatus({ deleted: true, active: '0' })).toEqual({ label: 'Deleted', tone: 'danger' });
  });

  it('space and booking words are the server\'s own status_label words', () => {
    /* node-admin spaces.helper.js and bookings.helper.js STATUS_LABELS */
    expect(Object.values(SPACE_STATUS).map((s) => s.label)).toEqual(['Live', 'Draft', 'Switched off', 'No opening hours']);
    expect(Object.values(BOOKING_STATUS).map((s) => s.label)).toEqual(['Upcoming', 'Completed', 'Cancelled', 'Unknown status']);
    expect(SPACE_TONE).toEqual({ live: 'success', draft: 'info', inactive: 'danger', no_calendar: 'warning' });
  });

  it('a Booking Log line the key does not know gets no colour', () => {
    expect(bookingLogTone('Payment Done')).toBe('info');
    expect(bookingLogTone('Booking Cancel')).toBe('danger');
    expect(bookingLogTone('Status changed')).toBeUndefined();
  });

  /* The API works the status out (one SQL expression for the badge, the filter and the sort; its order of
     checks is tested in node-admin dogs-qc3/qc4), so the screen only names and colours it. */
  it('a dog shows the status the API worked out, each in its own meaningful colour', () => {
    expect(dogStatus({ state: 'active' })).toEqual({ label: 'Active', tone: 'success' });
    expect(dogStatus({ state: 'vaccination' })).toEqual({ label: 'Vaccination expired', tone: 'warning' });
    expect(dogStatus({ state: 'suspended' })).toEqual({ label: 'Suspended', tone: 'danger' });
    expect(dogStatus({ state: 'review' })).toEqual({ label: 'Needs review', tone: 'violet' });
    expect(dogStatus({ state: 'draft' })).toEqual({ label: 'Draft', tone: 'info' });
    expect(dogStatus({ state: 'inactive' })).toEqual({ label: 'Deactivated', tone: 'neutral' });
    // A key this screen does not know is never shown as bookable.
    expect(dogStatus({ state: 'something-new' as never })).toEqual({ label: 'Needs review', tone: 'violet' });
  });

  it('every gift card state has a colour, and a payout row follows its bank account', () => {
    const card = { price_cents: 5000, used_cents: 0, remaining_cents: 5000, expire_date: '2027-01-01', scheduled_date: null };
    const states = [
      giftCardStatus(card, '2026-12-03'),
      giftCardStatus({ ...card, used_cents: 1000, remaining_cents: 4000 }, '2026-12-03'),
      giftCardStatus({ ...card, used_cents: 5000, remaining_cents: 0 }, '2026-12-03'),
      giftCardStatus({ ...card, scheduled_date: '2026-12-25' }, '2026-12-03'),
      giftCardStatus(card, '2027-02-01'),
    ];
    expect(states).toEqual(['Available', 'Partly used', 'Used', 'Scheduled', 'Expired']);
    for (const s of states) expect(GIFT_CARD_STATUS[s].label).toBe(s);
    const host = (on_file: boolean, changed_recently: boolean) => ({ host: { bank: { on_file, changed_recently } } }) as Parameters<typeof payoutBankStatus>[0];
    expect(payoutBankStatus(host(true, false)).tone).toBe('success');
    expect(payoutBankStatus(host(true, true)).tone).toBe('warning');
    expect(payoutBankStatus(host(false, false)).tone).toBe('danger');
  });
});

describe('Customers list row colours', () => {
  it('colours each account by its status and keeps the status word on the row', async () => {
    mount(<CustomersPage />, ['customers.view', 'customers.edit']);
    expect(await screen.findByText('Sarah O****')).toBeInTheDocument();
    expect(rowOf('Sarah O****')).toHaveAttribute('data-row-tone', 'success');
    expect(rowOf('Tom O****')).toHaveAttribute('data-row-tone', 'danger');
    expect(rowOf('Gina O****')).toHaveAttribute('data-row-tone', 'danger');
    expect(rowOf('Omar O****')).toHaveAttribute('data-row-tone', 'danger');
    /* Colour is never the only sign: each row still says its status in words. */
    expect(rowOf('Sarah O****')).toHaveTextContent('Verified');
    expect(rowOf('Tom O****')).toHaveTextContent('Suspended');
    expect(rowOf('Omar O****')).toHaveTextContent('Deleted');
  });

  it('shows the colour key in the toolbar, beside the Filters button', async () => {
    mount(<CustomersPage />, ['customers.view']);
    const key = await keyOf();
    expect(toolbarRow()).toContainElement(key);
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Green: Verified', 'Amber: Unverified', 'Red: Suspended', 'Red: Deleted']);
  });
});

describe('Spaces list row colours', () => {
  it('gives live, draft, switched off and no opening hours each their own colour', async () => {
    mount(<SpacesPage />, ['spaces.view']);
    expect(await screen.findByText('Big Yard')).toBeInTheDocument();
    expect(rowOf('Big Yard')).toHaveAttribute('data-row-tone', 'success');
    // 3 Dec 2026: a draft is blue on spaces and dogs alike (one word, one colour on every screen).
    expect(rowOf('Draft Yard')).toHaveAttribute('data-row-tone', 'info');
    expect(rowOf('Quiet Yard')).toHaveAttribute('data-row-tone', 'danger');
    expect(rowOf('Closed Yard')).toHaveAttribute('data-row-tone', 'warning');
    expect(rowOf('Closed Yard')).toHaveTextContent('No opening hours');
  });

  it('shows the colour key in the toolbar', async () => {
    mount(<SpacesPage />, ['spaces.view']);
    const key = await keyOf();
    expect(toolbarRow()).toContainElement(key);
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Green: Live', 'Blue: Draft', 'Red: Switched off', 'Amber: No opening hours']);
  });
});

describe('Reviews list row colours', () => {
  it('colours shown and hidden reviews and shows the key in the toolbar', async () => {
    mount(<ReviewsPage />, ['reviews.view']);
    expect(await screen.findByText('Polite guest')).toBeInTheDocument();
    expect(rowOf('Great space')).toHaveAttribute('data-row-tone', 'success');
    expect(rowOf('Polite guest')).toHaveAttribute('data-row-tone', 'warning');
    expect(rowOf('Polite guest')).toHaveTextContent('Hidden');
    const key = await keyOf();
    expect(toolbarRow()).toContainElement(key);
    expect(key).toHaveTextContent('Shown');
    expect(key).toHaveTextContent('Hidden');
  });
});

describe('Booking Log colours', () => {
  it('colours each status line, leaves an unknown line plain, and keys the colours in the card header', () => {
    const at = '2026-11-01T01:00:00.000Z';
    render(
      <LegacyBookingHistory
        record={{
          timeline: [
            { id: 1, status: 'other', label: 'Started', amount_cents: 0, at },
            { id: 2, status: 'upcoming', label: 'Booked', amount_cents: 0, at },
            { id: 3, status: 'cancelled', label: 'Cancelled', amount_cents: 0, at },
            { id: 4, status: 'other', label: 'Something new', amount_cents: 0, at },
          ],
          reschedules: [],
        }}
      />,
    );
    const log = screen.getByRole('table', { name: 'Booking Log' });
    const lineOf = (text: string) => within(log).getByText(text).closest('tr') as HTMLTableRowElement;
    expect(lineOf('Processing')).toHaveAttribute('data-row-tone', 'warning');
    expect(lineOf('Payment Done')).toHaveAttribute('data-row-tone', 'info');
    expect(lineOf('Booking Cancel')).toHaveAttribute('data-row-tone', 'danger');
    expect(lineOf('Something new')).not.toHaveAttribute('data-row-tone');
    const key = screen.getByRole('note', { name: 'What the row colours mean' });
    expect(within(key).getAllByRole('listitem')).toHaveLength(5);
  });
});
