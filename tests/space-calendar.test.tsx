import { calendarView, paging } from './paging-fixtures';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import { SpaceCalendar } from '@/modules/spaces/SpaceCalendar';
import type { Permission } from '@/types';

const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const STORED_BLOCK = { order: '0', allday: '1', end_time: '07:30 AM', start_time: '06:30 AM', updatetime: '17/09/2026 11:13 am', specialdate: '2026-12-25' };
const REPEAT_BLOCK = { order: 1, allday: '2', specialdate: '2026-11-21', start_time: '7:00 AM', end_time: '4:00 PM', issingleday: 1, mark_as_close: 0 };
const OLD_SITE = { specialdate: '2027-01-15', start_date: '2027-01-15', end_date: '2027-01-15', mark_as_close: 1, issingleday: 1, allday: '1', source: 'dtm_space_unavailable' };
const CAL = {
  space: { id: 511, space_no: 300511, name: 'Free range', host_id: 990000804, isdraft: false, isactive: true },
  has_row: true,
  working_hours: { start_time: Object.fromEntries(days.map((d) => [d, ['07:00 AM']])), end_time: Object.fromEntries(days.map((d) => [d, ['05:30 PM']])) },
  open_days: days.map((d) => d.toLowerCase()),
  first_available_date: '2025-11-29',
  blocks: [
    { index: 0, entry: STORED_BLOCK, from_old_site: false },
    { index: 1, entry: REPEAT_BLOCK, from_old_site: false },
    { index: 2, entry: OLD_SITE, from_old_site: true },
  ],
  bookings: [{ id: 1, booking_id: '500290', booking_date: '2026-11-02', booking_status: '1', checkin_time: '01:00 pm', checkout_time: '02:00 pm' }],
  today: '2026-10-25',
  zone: 'Australia/Perth',
};

const BOOKINGS = {
  rows: [{ id: 1, booking_id: '500290', booking_date: '2026-11-02', checkin_time: '01:00 pm', checkout_time: '02:00 pm', status: '1', status_label: 'Upcoming', guest: { id: 700, name: 'Donna Evans' } }],
  total: 1, page: 1, per_page: 10, total_pages: 1, sides: { upcoming: 1, past: 8029 }, today: '2026-10-25', notice: null,
};
/* Many blocks, to page through: 23 single closed days in 2027 and 2 past ones. */
const MANY = Array.from({ length: 23 }, (_, i) => ({ index: 10 + i, from_old_site: false, entry: { order: i, allday: '1', specialdate: `2027-02-${String(i + 1).padStart(2, '0')}`, mark_as_close: 1, issingleday: 1 } }));
const PAST = [0, 1].map((i) => ({ index: 100 + i, from_old_site: false, entry: { order: 100 + i, allday: '1', specialdate: `2026-01-0${i + 1}`, start_time: '9:00 AM', end_time: '10:00 AM', mark_as_close: 0, issingleday: 1 } }));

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
      const route = url.pathname.replace(/^\/api/, '');
      const store = (handler('GET', '/spaces/511/calendar', undefined)?.body as { data?: typeof CAL } | undefined)?.data ?? CAL;
      const raw = handler(method, path, body);
      const q = Object.fromEntries(url.searchParams);
      const blockParams = { ...q, page: Number(q.page) || 1, per_page: Number(q.per_page) || 10 };
      let answer: { status?: number; body: unknown };
      if (route === '/spaces/511/calendar' && method === 'GET') {
        const block_page = calendarView.blockPage(store.blocks, store.today);
        answer = ok(q.view === 'edit' ? store : { ...store, block_page, current_month: store.today.slice(0, 7), weekly: calendarView.weekSummary(store.working_hours), bookable_from: 'Now' });
      } else if (route.startsWith('/spaces/511/calendar/blocks')) {
        answer = ok(calendarView.blockPage(store.blocks, store.today, blockParams, body));
      } else if (route.endsWith('/calendar/month')) {
        const counts = (raw?.body as { data?: { days?: unknown[] } } | undefined)?.data?.days ?? [];
        answer = ok({ grid: calendarView.monthGrid(q.month, store, counts) });
      } else if (route.endsWith('/calendar/bookings')) {
        const data = (raw?.body as { data?: typeof BOOKINGS } | undefined)?.data ?? BOOKINGS;
        answer = ok({ ...data, pagination: paging(data.page, data.per_page, data.total, data.rows.length), sides: { ...data.sides, all: data.sides.upcoming + data.sides.past } });
      } else answer = raw ?? (path === '/auth/me' ? ok(session.user) : ok({}));
      return new Response(JSON.stringify(answer.body), { status: answer.status ?? 200, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(permissions: Permission[] = ['spaces.view', 'spaces.calendar']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: '/', element: <SpaceCalendar spaceId={511} canEdit={permissions.includes('spaces.calendar')} /> }]);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
}
const puts = () => calls.filter((c) => c.method === 'PUT');
/** The "Block a date" form of the editor. */
const blockForm = () => within(screen.getByRole('group', { name: 'Block a date' }));
/** The review popup, read as [field, before, after] per change. */
const reviewed = () =>
  within(screen.getByRole('dialog', { name: 'Review changes' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [within(row).getByRole('rowheader').textContent, ...within(row).getAllByRole('cell').slice(0, 2).map((cell) => cell.textContent)]);

describe('Space calendar', () => {
  it('shows the week, the blocks (repeat, old site) and upcoming bookings; no Edit without spaces.calendar', async () => {
    mount(['spaces.view']);
    expect(await screen.findAllByText('7:00 AM–5:30 PM')).toHaveLength(7);
    expect(screen.getAllByText('10.5 h')).toHaveLength(7);
    expect(screen.getByText(/Every Saturday from then on/)).toBeInTheDocument();
    expect(screen.getAllByText('From the old site').some((el) => el.tagName !== 'OPTION')).toBe(true);
    expect(screen.getByText(/6:30 AM – 7:30 AM blocked/)).toBeInTheDocument();
    expect(await screen.findByText(/1:00 PM – 2:00 PM · #500290/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit calendar' })).toBeNull();
  });

  it('save: unchanged days and stored blocks go back exactly as stored; a changed day, a new block and an old-site removal as the app sends them', async () => {
    /* The date picker opens on the current month. Pin "today" to November 2026 so the test picks
       1 November whatever day it runs on (it started failing on 1 December 2026). Only Date is
       faked; timers stay real, so the screen's own waits still run. */
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    handler = (m) => (m === 'PUT' ? ok({ created: false }) : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    await userEvent.click(within(screen.getByText('Monday').closest('li')!).getByRole('button', { name: 'Add hours' }));
    await userEvent.click(screen.getByRole('button', { name: /Remove the block on 15\/01\/2027/ }));
    await userEvent.click(screen.getByRole('radio', { name: 'Some hours' }));
    await userEvent.click(screen.getByRole('button', { name: 'Date or dates' }));
    const firstDay = screen.getAllByRole('button', { name: /^01\/11\/2026$/ })[0]!;
    await userEvent.click(firstDay);
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await userEvent.click(screen.getByRole('checkbox', { name: /Repeat every week/ }));
    /* Adding a block opens the review at once: no second trip to Save calendar (owner, 23 Dec 2026). */
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    expect(screen.getByText('Not saved yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    const body = puts()[0]!.body as { working_hours: { start_time: Record<string, string[]>; end_time: Record<string, string[]> }; special_working_hours: unknown[]; remove_live_block_dates?: string[]; first_available_date: string };
    expect(body.working_hours.start_time.Tuesday).toEqual(['07:00 AM']);
    expect(body.working_hours.start_time.Sunday).toEqual([]);
    expect(body.working_hours.start_time.Monday).toEqual(['7:00 AM', '6:00 PM']); // the new opening starts after the last one ends
    expect(body.working_hours.end_time.Monday).toEqual(['5:30 PM', '8:00 PM']);
    expect(body.special_working_hours.slice(0, 2)).toEqual([STORED_BLOCK, REPEAT_BLOCK]);
    expect(body.special_working_hours[2]).toEqual({ order: 2, allday: '2', specialdate: '2026-11-01', mark_as_close: 0, issingleday: 1, start_time: '9:00 AM', end_time: '5:00 PM' });
    expect(body.special_working_hours).toHaveLength(3);
    expect(body.remove_live_block_dates).toEqual(['2027-01-15']);
    expect(body.first_available_date).toBe('2025-11-29');
    expect(await screen.findByText('Calendar saved')).toBeInTheDocument();
  });

  it("the app's refusal (a booking would be stranded) is shown in its words", async () => {
    handler = (m) => (m === 'PUT' ? { status: 400, body: { success: '0', message: 'These Monday hours would leave a confirmed booking on 02/11/2026 (01:00 pm - 02:00 pm) outside your opening hours.', type: 'calendar_booking_clash', data: null } } : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Monday' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findAllByText(/These Monday hours would leave a confirmed booking/)).length).toBeGreaterThan(0);
    /* Back on the editor as it was left, where the message is, with Monday still off. */
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Monday' })).not.toBeChecked();
  });

  it('Save calendar shows what would change first, old beside new; nothing is sent until Save changes', async () => {
    handler = (m) => (m === 'PUT' ? ok({ created: false }) : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    await userEvent.click(screen.getByRole('button', { name: /Remove the block on 15\/01\/2027/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(reviewed()).toEqual([
      ['Sunday', '7:00 AM to 5:30 PM', 'Closed'],
      ['Blocked date removed', '15/01/2027 · whole day', 'Empty'],
    ]);
    expect(puts()).toHaveLength(0);
    /* Keep editing goes back to the editor as it was left. */
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Sunday' })).not.toBeChecked();
    expect(puts()).toHaveLength(0);
    /* Two quick presses are one save. */
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    await userEvent.dblClick(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Calendar saved')).toBeInTheDocument();
    expect(puts()).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('each change can be put back from the review; what is left is all that is saved', async () => {
    handler = (m) => (m === 'PUT' ? ok({ created: false }) : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Tuesday' }));
    await userEvent.click(screen.getByRole('button', { name: /Remove the block on 15\/01\/2027/ }));
    await userEvent.click(screen.getByRole('button', { name: /Remove the block on 25\/12\/2026/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(reviewed().map(([field]) => field)).toEqual(['Tuesday', 'Sunday', 'Blocked date removed', 'Blocked date removed']);
    await userEvent.click(screen.getByRole('button', { name: 'Revert Sunday' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Revert Blocked date removed' })[1]!);
    expect(reviewed()).toEqual([
      ['Tuesday', '7:00 AM to 5:30 PM', 'Closed'],
      ['Blocked date removed', '25/12/2026 · 6:30 AM to 7:30 AM', 'Empty'],
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    const body = puts()[0]!.body as { working_hours: { start_time: Record<string, string[]> }; special_working_hours: unknown[]; remove_live_block_dates?: string[] };
    expect(body.working_hours.start_time.Sunday).toEqual(['07:00 AM']); // exactly as stored again
    expect(body.working_hours.start_time.Tuesday).toEqual([]);
    expect(body.special_working_hours).toEqual([REPEAT_BLOCK]);
    expect(body).not.toHaveProperty('remove_live_block_dates'); // the old site's block stays
  });

  it('a new block and the first available date can be put back too; the last one put back closes the review for good', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T01:00:00Z'));
    onTestFinished(() => {
      vi.useRealTimers();
    });
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Date or dates' }));
    await userEvent.click(screen.getAllByRole('button', { name: /^20\/11\/2026$/ })[0]!);
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    expect(reviewed()).toEqual([['Blocked date added', 'Empty', '20/11/2026 · whole day']]);
    await userEvent.click(screen.getByRole('button', { name: 'Revert Blocked date added' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Not saved yet')).toBeNull();
    /* The review stays closed while the next change is made; only Add block and Save calendar open it. */
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(puts()).toHaveLength(0);
  });

  it('with nothing changed, and for a space with no calendar yet, there is nothing to compare: the save goes straight through', async () => {
    handler = (m) => (m === 'PUT' ? ok({ created: false }) : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a first calendar is saved without a review', async () => {
    const none = { ...CAL, has_row: false, blocks: [], first_available_date: null, working_hours: { start_time: {}, end_time: {} } };
    handler = (m, p) => (m === 'PUT' ? ok({ created: true }) : p === '/spaces/511/calendar' ? ok(none) : undefined);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Monday' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(await screen.findByText('Calendar created')).toBeInTheDocument();
    expect(puts()).toHaveLength(1);
  });

  it('quick checks: overlapping openings and a repeating range are stopped before sending', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    await userEvent.click(within(screen.getByText('Tuesday').closest('li')!).getByRole('button', { name: 'Add hours' }));
    await userEvent.selectOptions(screen.getByLabelText('Tuesday opening 2 from'), '9:00 AM');
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Time slots for Tuesday cannot overlap.');
    expect(puts()).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
    /* Each message stands where its mistake is: Tuesday's at Tuesday, the block's under the block form. */
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Time slots for Tuesday cannot overlap.', 'Choose the date (or dates) to block.']);
    expect(within(screen.getByText('Tuesday').closest('li')!).getByRole('alert')).toHaveTextContent('Time slots for Tuesday cannot overlap.');
    expect(blockForm().getByRole('alert')).toHaveTextContent('Choose the date (or dates) to block.');
  });

  describe('adding a block is one flow (owner, 23 Dec 2026)', () => {
    /** Pins "today" to November 2026, so the date picker opens on a month the test can pick from. */
    const november = () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-15T01:00:00Z'));
      onTestFinished(() => {
        vi.useRealTimers();
      });
    };
    /**
     * Chooses one day in the block form's date picker.
     *
     * @param day - The day as the picker names it, such as "20/11/2026".
     */
    const pick = async (day: string) => {
      await userEvent.click(screen.getByRole('button', { name: 'Date or dates' }));
      await userEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${day}$`) })[0]!);
      await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    };

    it('the review opens as soon as the block is added, and Save changes there finishes it', async () => {
      november();
      handler = (m) => (m === 'PUT' ? ok({ created: false }) : undefined);
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(reviewed()).toEqual([['Blocked date added', 'Empty', '20/11/2026 · whole day']]);
      expect(puts()).toHaveLength(0);
      await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
      await waitFor(() => expect(puts()).toHaveLength(1));
      expect(await screen.findByText('Calendar saved')).toBeInTheDocument();
    });

    it('a block left for later says "Not saved yet", and the save bar counts what is unsaved', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      expect(screen.getByText('Saving changes what guests can book straight away.')).toBeInTheDocument();
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
      expect(screen.getByText(/^1 unsaved change\b/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('checkbox', { name: 'Sunday' }));
      expect(screen.getByText(/^2 unsaved changes\b/)).toBeInTheDocument();
      expect(puts()).toHaveLength(0);
    });

    it('listing a block shows no success message: nothing has been saved yet', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
      /* The list with the new block has been asked for and answered... */
      expect(await screen.findByText('Not saved yet')).toBeInTheDocument();
      expect(calls.some((c) => c.method === 'POST' && c.path.includes('/calendar/blocks/preview'))).toBe(true);
      /* ...and that answer is a list, not a save: no toast may claim otherwise. The request layer
         shows its own success message 600 ms after a write nobody else reported. */
      await new Promise((resolve) => setTimeout(resolve, 750));
      expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    });

    it('a first calendar has nothing to compare: the block is only listed, and the bar counts it', async () => {
      november();
      const none = { ...CAL, has_row: false, blocks: [], first_available_date: null, working_hours: { start_time: {}, end_time: {} } };
      handler = (_m, p) => (p === '/spaces/511/calendar' ? ok(none) : undefined);
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
      expect(screen.getByText(/^1 unsaved change\b/)).toBeInTheDocument();
    });

    it('the block form explains its own mistakes under the form, at the control at fault', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('radio', { name: 'Some hours' }));
      await userEvent.selectOptions(screen.getByLabelText('Blocked to'), '8:00 AM');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(blockForm().getByRole('alert')).toHaveTextContent('The blocked hours must end after they start.');
      expect(screen.getByLabelText('Blocked to')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByLabelText('Blocked to')).toHaveFocus();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByText('Not saved yet')).toBeNull();
      /* Changing the field takes the message away. */
      await userEvent.selectOptions(screen.getByLabelText('Blocked to'), '5:00 PM');
      expect(blockForm().queryByRole('alert')).toBeNull();
      expect(screen.getByLabelText('Blocked to')).not.toHaveAttribute('aria-invalid');
    });

    it('two mistakes in the block form are shown together; the date button is marked, described and takes focus', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await userEvent.click(screen.getByRole('radio', { name: 'Some hours' }));
      await userEvent.selectOptions(screen.getByLabelText('Blocked to'), '8:00 AM');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(blockForm().getAllByRole('alert').map((alert) => alert.textContent)).toEqual(['Choose the date (or dates) to block.', 'The blocked hours must end after they start.']);
      const dates = screen.getByRole('button', { name: 'Date or dates' });
      expect(dates).toHaveFocus();
      expect(dates).toHaveAttribute('data-invalid', 'true');
      expect(dates).toHaveAccessibleDescription(/Choose the date \(or dates\) to block\.$/);
      expect(screen.getByLabelText('Blocked to')).toHaveAccessibleDescription('The blocked hours must end after they start.');
      /* Choosing a date takes both messages away: they described the form before the change. */
      await pick('20/11/2026');
      expect(blockForm().queryByRole('alert')).toBeNull();
      expect(dates).not.toHaveAttribute('data-invalid');
      expect(dates).toHaveAccessibleDescription('20/11/2026');
    });

    it('the same block cannot be listed twice: one already stored, and one just added', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      /* The stored repeating block: Saturdays from 21/11/2026, 7:00 AM to 4:00 PM. */
      await pick('21/11/2026');
      await userEvent.click(screen.getByRole('radio', { name: 'Some hours' }));
      await userEvent.selectOptions(screen.getByLabelText('Blocked from'), '7:00 AM');
      await userEvent.selectOptions(screen.getByLabelText('Blocked to'), '4:00 PM');
      await userEvent.click(screen.getByRole('checkbox', { name: /Repeat every week/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(blockForm().getByRole('alert')).toHaveTextContent('That block is already on the list.');
      expect(screen.queryByRole('dialog')).toBeNull();
      /* A new one is added once... */
      await userEvent.click(screen.getByRole('checkbox', { name: /Repeat every week/ }));
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
      /* ...and refused the second time. */
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(blockForm().getByRole('alert')).toHaveTextContent('That block is already on the list.');
      expect(screen.getAllByText('Not saved yet')).toHaveLength(1);
    });

    it('a mistake in the week found while adding a block is shown at its day; the block is kept and the review waits', async () => {
      november();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
      await userEvent.click(within(screen.getByText('Tuesday').closest('li')!).getByRole('button', { name: 'Add hours' }));
      await userEvent.selectOptions(screen.getByLabelText('Tuesday opening 2 from'), '9:00 AM');
      await pick('20/11/2026');
      await userEvent.click(screen.getByRole('button', { name: 'Add block' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(within(screen.getByText('Tuesday').closest('li')!).getByRole('alert')).toHaveTextContent('Time slots for Tuesday cannot overlap.');
      expect(screen.getByLabelText('Tuesday opening 1 from')).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByText('Not saved yet')).toBeInTheDocument();
      /* Changing that day takes its message away. */
      await userEvent.selectOptions(screen.getByLabelText('Tuesday opening 2 from'), '6:00 PM');
      expect(within(screen.getByText('Tuesday').closest('li')!).queryByRole('alert')).toBeNull();
    });
  });

  it('an opening that ends before it starts is stopped at its day, the way the app refuses it; closing at midnight is allowed', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit calendar' }));
    /* 7:00 AM to 6:00 AM would be 23 hours overnight: the app allows at most 12. */
    await userEvent.selectOptions(screen.getByLabelText('Tuesday opening 1 to'), '6:00 AM');
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(within(screen.getByText('Tuesday').closest('li')!).getByRole('alert')).toHaveTextContent('Tuesday: an opening must end after it starts.');
    expect(screen.getByLabelText('Tuesday opening 1 from')).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(puts()).toHaveLength(0);
    await userEvent.selectOptions(screen.getByLabelText('Tuesday opening 1 to'), '12:00 AM');
    await userEvent.click(screen.getByRole('button', { name: 'Save calendar' }));
    expect(screen.getByRole('dialog', { name: 'Review changes' })).toBeInTheDocument();
  });

  it('a space without a calendar says guests cannot book it', async () => {
    handler = (_m, p) => (p === '/spaces/511/calendar' ? ok({ ...CAL, has_row: false, blocks: [], working_hours: { start_time: {}, end_time: {} } }) : undefined);
    mount();
    expect(await screen.findByText(/has no calendar yet, so guests cannot book it/)).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: /: closed$/ })).toHaveLength(7); // every day on the week timeline
  });

  it('blocks: upcoming first, ten a page, filters by kind, past and dates', async () => {
    handler = (_m, p) => (p === '/spaces/511/calendar' ? ok({ ...CAL, blocks: [...CAL.blocks, ...MANY, ...PAST] }) : undefined);
    mount(['spaces.view']);
    expect(await screen.findByText('Blocked dates and hours (28)')).toBeInTheDocument();
    expect(screen.getByText(/01\/02\/2027/)).toBeInTheDocument();
    expect(screen.queryByText(/11\/02\/2027/)).toBeNull();
    expect(screen.getAllByText(/Showing 1–10 of 26/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('radio', { name: 'Past' }));
    expect(await screen.findByText(/01\/01\/2026/)).toBeInTheDocument();
    expect(screen.queryByText(/01\/02\/2027/)).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'repeat');
    expect(screen.getAllByText(/Every Saturday from then on/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/01\/02\/2027/)).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'old_site');
    expect(screen.getAllByText('From the old site').some((el) => el.tagName !== 'OPTION')).toBe(true);
    await userEvent.selectOptions(screen.getByLabelText('Kind'), 'hours');
    expect(screen.getAllByRole('listitem').filter((li) => /^\d{2}\/\d{2}\/\d{4}/.test(li.textContent ?? '') && / blocked/.test(li.textContent ?? ''))).toHaveLength(4); // the stored 6:30-7:30 block, the weekly repeat and the two past ones
  });

  it('bookings: upcoming by default from the server; history, status, dates and search reach the server', async () => {
    mount(['spaces.view']);
    expect(await screen.findByText('Donna Evans')).toBeInTheDocument();
    expect(screen.getByText(/1:00 PM – 2:00 PM · #500290/)).toBeInTheDocument();
    const path = () => calls.filter((c) => c.path.startsWith('/spaces/511/calendar/bookings')).at(-1)!.path;
    expect(path()).toBe('/spaces/511/calendar/bookings?when=upcoming&page=1&per_page=10');
    await userEvent.click(screen.getByRole('radio', { name: /History/ }));
    await waitFor(() => expect(path()).toBe('/spaces/511/calendar/bookings?when=past&page=1&per_page=10'));
    await userEvent.click(screen.getByText('Cancelled'));
    await waitFor(() => expect(path()).toBe('/spaces/511/calendar/bookings?when=past&page=1&per_page=10&status=3'));
    await userEvent.type(screen.getByLabelText('Search bookings'), '500290');
    await waitFor(() => expect(path()).toContain('search=500290'));
    expect(within(screen.getByRole('radio', { name: /History/ })).getByText('8,029')).toBeInTheDocument();
  });

  it('the month at a glance: open, blocked and closed days, bookings per day from the server, month by month', async () => {
    handler = (_m, p) =>
      p.startsWith('/spaces/511/calendar/month')
        ? ok({ month: p.slice(-7), days: p.endsWith('2026-12') ? [{ date: '2026-12-24', upcoming: 3, completed: 0, cancelled: 1 }] : [{ date: '2026-11-02', upcoming: 1, completed: 0, cancelled: 0 }] })
        : undefined;
    mount(['spaces.view']);
    expect(await screen.findByRole('grid', { name: 'October 2026' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '25/10/2026: Open' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('gridcell', { name: '02/11/2026: Open, 1 booking' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '21/11/2026: Some hours blocked' })).toBeInTheDocument();
    expect(screen.getByRole('gridcell', { name: '28/11/2026: Some hours blocked' })).toBeInTheDocument(); // the weekly repeat
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(await screen.findByRole('gridcell', { name: '25/12/2026: Some hours blocked' })).toBeInTheDocument(); // the stored 6:30-7:30 block
    expect(screen.getByRole('gridcell', { name: '24/12/2026: Open, 3 bookings, 1 cancelled' })).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/spaces/511/calendar/month?month=2026-12')).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    expect(await screen.findByRole('grid', { name: 'October 2026' })).toBeInTheDocument();
  });
});
