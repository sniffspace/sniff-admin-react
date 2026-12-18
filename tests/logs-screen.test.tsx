// Exercise the activity-log screen through its normal route and server-owned pagination.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';

/** A query string as a person reads it: %20 and + are both spaces. */
const plain = (value: string | undefined) => decodeURIComponent(String(value ?? '')).replace(/\+/g, ' ');
import LogsPage from '@/modules/logs/LogsPage';
import LogDetailPage from '@/modules/logs/LogDetailPage';
import { logApi } from '@/modules/logs/api';
import * as files from '@/lib/http';

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const ROW = {
  id: 980011,
  when: '2026-12-04 09:15:00',
  kind: 'Booking cancelled',
  family: 'booking',
  family_label: 'Booking',
  status: { tone: 'neutral', label: 'Recorded' },
  summary: 'Booking #50050 was cancelled by the host.',
  changed: 'booking_status',
  device: 'web',
  reference: 50050,
  space_name: 'Riverside Run',
  about: { kind: 'booking', kind_label: 'Booking', label: 'Booking #50050', detail: 'Riverside Run', number: 50050, href: '/bookings/50', hint: 'Booking record 50' },
  who: { id: 42, name: 'Jo S***', label: 'Jo S***', role: 'host', href: '/customers/42' },
};
const PROBLEM = {
  ...ROW,
  id: 980012,
  kind: 'Payment failed',
  family: 'problem',
  family_label: 'Problem',
  status: { tone: 'danger', label: 'Failed or blocked' },
  summary: 'Card was declined.',
  changed: '',
  about: { kind: 'none', kind_label: '', label: 'General', detail: '', number: null, href: null, hint: 'This entry is not about one space, dog or booking.' },
};

let answer: Record<string, unknown>;
let asked: string[];

beforeEach(() => {
  asked = [];
  answer = {
    rows: [ROW, PROBLEM],
    selection_key: "scope-one",
    total: 2,
    page: 1,
    per_page: 25,
    total_pages: 1,
    window: null,
    scope: 'every entry in the log',
    counting: false,
    counting_notice: null,
    reads_by: 'window',
    counted: true,
    locked: [],
    max_window_days: 31,
    key: [],
    row_key: [ROW.status, PROBLEM.status],
    pagination: { page: 1, per_page: 25, total_pages: 1, summary: 'Showing 1–2 of 2', pages: [1],
      previous_page: null, next_page: null, per_page_options: [10,25,50,100], page_label: 'Page 1 of 1', compact_label: '1 / 1' },
    notice: null,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      asked.push(url.pathname.replace(/^\/api/, '') + url.search);
      /* The export button is offered on a permission, and that is read from /auth/me. */
      const data = url.pathname.endsWith('/auth/me')
        ? { id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['logs.view'], avatar: 'AO' }
        : url.pathname.endsWith('/logs/types')
        ? { rows: [{ value: 'Booking cancelled', label: 'Booking cancelled', count: 4 }], user_types: [{ value: 'Host', label: 'Host (3)', count: 3 }], notice: null }
        : url.pathname.endsWith('/logs')
          ? answer
          : {};
      return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  sessionStorage.removeItem('sniff-log-export-part');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  act(() => session.clear());
});

function mount(url = '/system/logs') {
  session.set('tok', {
    id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['logs.view'], avatar: 'AO',
  });
  const router = createMemoryRouter([{ path: '/system/logs', element: <LogsPage /> }], { initialEntries: [url] });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

it('opens on the whole log - no days sent - and says what it covers in the words Node gave', async () => {
  mount();
  expect(await screen.findByText(/Booking #50050 was cancelled/)).toBeInTheDocument();
  const logCall = asked.find((a) => a.startsWith('/logs?')) ?? '';
  expect(logCall).not.toContain('from=');
  expect(logCall).not.toContain('to=');
  expect(screen.getByText('every entry in the log').parentElement).toHaveTextContent('Showing every entry in the log');
});

it('says what each entry is about in one column, with no bare record number, entry number or dash', async () => {
  mount();
  await screen.findByText(/Card was declined/);
  expect(screen.getAllByRole('columnheader').map((h) => h.textContent?.trim()).filter(Boolean)).toEqual(['When', 'Type', 'What happened', 'Who', 'About', 'Actions']);
  const rows = screen.getAllByRole('row').filter((row) => row.hasAttribute('data-row-tone'));
  const about = within(rows[0]!).getByRole('link', { name: 'Booking #50050' });
  expect(about).toHaveAttribute('href', '/bookings/50');
  expect(within(rows[0]!).getByText('at Riverside Run')).toBeInTheDocument();
  expect(within(rows[0]!).getByRole('link', { name: 'Jo S***' })).toHaveAttribute('href', '/customers/42');
  /* an entry about no record says so in words */
  expect(within(rows[1]!).getByText('General')).toHaveAttribute('class', expect.stringContaining('aboutNone'));
  for (const row of rows) expect(row).not.toHaveTextContent('—');
});

it('shows that the log is still being counted, and asks again until the total arrives', async () => {
  answer = { ...answer, total: null, counted: false, counting: true, has_more: true, cursor: 'walk-signed',
    counting_notice: "Counting the log's entries. The total and the page numbers will appear in a moment.",
    pagination: { page: 1, per_page: 25, total_pages: null, summary: 'Showing 2 entries', pages: [1],
      previous_page: null, next_page: 2, per_page_options: [10, 25], page_label: 'Page 1', compact_label: '1' } };
  mount();
  expect(await screen.findByText(/Counting the log's entries/)).toHaveAttribute('role', 'status');
  const before = asked.filter((a) => a.startsWith('/logs?')).length;
  answer = { ...answer, total: 2, counted: true, counting: false, counting_notice: null, has_more: false, cursor: null,
    pagination: { page: 1, per_page: 25, total_pages: 1, summary: 'Showing 1–2 of 2', pages: [1],
      previous_page: null, next_page: null, per_page_options: [10, 25], page_label: 'Page 1 of 1', compact_label: '1 / 1' } };
  await waitFor(() => expect(asked.filter((a) => a.startsWith('/logs?')).length).toBeGreaterThan(before), { timeout: 4000 });
  await waitFor(() => expect(screen.queryByText(/Counting the log's entries/)).toBeNull());
  expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
});

it('sends the chosen days as the window the server understands', async () => {
  mount('/system/logs?day_from=2026-11-01&day_to=2026-11-30');
  await screen.findByText(/Booking #50050 was cancelled/);
  const logCall = asked.find((a) => a.startsWith('/logs?'));
  expect(logCall).toContain('from=2026-11-01');
  expect(logCall).toContain('to=2026-11-30');
  expect(logCall).not.toContain('day_from');
});

it('colours every entry and displays the API outcome in the badge and key', async () => {
  mount();
  await screen.findByText(/Card was declined/);
  const rows = screen.getAllByRole('row').filter(row => row.hasAttribute('data-row-tone'));
  expect(rows.map(row => row.getAttribute('data-row-tone'))).toEqual(['neutral','danger']);
  expect(within(rows[0]!).getByText('Recorded')).toBeInTheDocument();
  const key = screen.getByRole('note', { name: 'What the row colours mean' });
  expect(within(key).getByText('Failed or blocked')).toBeInTheDocument();
  expect(screen.getByText('Showing 1–2 of 2')).toBeInTheDocument();
});

it('keeps the pager on an empty partial search and renders the exact Node message', async () => {
  answer = { ...answer, total:null, counted:false, rows:[], has_more:true, reads_by:'scan', cursor:'next-signed',
    searched:{ message:'Checked 256 index entries in this part.', complete:false, entries_seen:256 },
    pagination:{ page:1, per_page:25, total_pages:null, summary:'No matches in this part of the search', pages:[1],
      previous_page:null, next_page:2, per_page_options:[10,25], page_label:'Page 1', compact_label:'1' } };
  mount();
  expect(await screen.findByText('Checked 256 index entries in this part.')).toBeInTheDocument();
  const nav = screen.getByRole('navigation',{name:'Pagination'});
  expect(within(nav).getByText('No matches in this part of the search')).toBeInTheDocument();
  expect(within(nav).getByRole('combobox',{name:'Rows per page'})).toHaveValue('25');
  await userEvent.click(within(nav).getByRole('button',{name:'Next page'}));
  await waitFor(()=>expect(asked.filter(a=>a.startsWith('/logs?')).at(-1)).toContain('after=next-signed'));
});

it('loads the URL cursor on refresh and drops it when sorting or changing page size', async () => {
  mount('/system/logs?page=2&after=reopened');
  await screen.findByText(/Booking #50050 was cancelled/);
  expect(asked.filter(a=>a.startsWith('/logs?'))).toHaveLength(1);
  expect(asked.some(a=>a.startsWith('/logs/types'))).toBe(false);
  expect(asked.find(a=>a.startsWith('/logs?'))).toContain('after=reopened');
  await userEvent.selectOptions(screen.getByRole('combobox',{name:'Rows per page'}),'50');
  await waitFor(()=>expect(asked.filter(a=>a.startsWith('/logs?')).at(-1)).toContain('per_page=50'));
  expect(asked.filter(a=>a.startsWith('/logs?')).at(-1)).not.toContain('after=');
});

it('offers the export, and asks the server for it with the same days and filters', async () => {
  mount('/system/logs?day_from=2026-11-05&day_to=2026-12-05&log_type=Booking+cancelled');
  await screen.findByText(/Booking #50050 was cancelled/);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: /Export CSV/ }));
  await waitFor(() => {
    const call = asked.find((a) => a.startsWith('/logs/export'));
    expect(plain(call)).toContain('from=2026-11-05');
    expect(plain(call)).toContain('log_type=Booking cancelled');
  });
});

it('resumes the same export after remounting and clears the continuation after the last part', async () => {
  const blob = (tail: string) => ({ slice: () => ({ text: async () => tail }) }) as unknown as Blob;
  vi.spyOn(files, 'saveFile').mockImplementation(() => {});
  const download = vi.spyOn(logApi, 'exportCsv')
    .mockResolvedValueOnce({ blob: blob('"# continuation","server.part"\r\n'), filename: 'logs.csv' })
    .mockResolvedValueOnce({ blob: blob('"#6","record"\r\n'), filename: 'logs-part-2.csv' });
  const view = mount();
  await screen.findByText(/Booking #50050 was cancelled/);
  await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
  await screen.findByRole('button', { name: 'Download next part' });
  view.unmount();
  mount();
  await screen.findByText(/Booking #50050 was cancelled/);
  await userEvent.click(screen.getByRole('button', { name: 'Download next part' }));
  expect(download.mock.calls[1]?.[0]).toMatchObject({ after: 'server.part' });
  await screen.findByRole('button', { name: 'Export CSV' });
  expect(sessionStorage.getItem('sniff-log-export-part')).toBeNull();
});

/** Opens one entry the way an address typed or shared by hand reaches it.
 * @param {string} url - The address under /system/logs.
 * @returns {object} The rendered screen and every log path the screen asked for.
 */
let entryExtra: Record<string, unknown> = {};
afterEach(() => { entryExtra = {}; });

function mountEntry(url: string) {
  const asked: string[] = [];
  session.set('tok', {
    id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['logs.view'], avatar: 'AO',
  });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const target = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
    if (/\/logs\//.test(target.pathname)) asked.push(target.pathname + target.search);
    const data = target.pathname.endsWith('/auth/me')
      ? { id: 1, name: 'Admin Owner', email: 'o@x', role: { id: 1, name: 'Administrator' }, permissions: ['logs.view'], avatar: 'AO' }
      : /\/logs\/\d+$/.test(target.pathname)
        ? { ...ROW, full_type: 'Booking cancelled', before: '', after: '', is_json: false, request: '',
            who: { ...ROW.who, sign_in: 'o@x' }, identity_revealed: false,
            text_page: { part: 1, previous: null, next: null, label: 'All of the stored text', empty: 'Nothing was recorded.' },
            ...entryExtra }
        : {};
    return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }));
  const router = createMemoryRouter([{ path: '/system/logs/:id', element: <LogDetailPage /> }], { initialEntries: [url] });
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { view, asked };
}

it('says so instead of loading for ever when the address holds no entry number', async () => {
  const { asked } = mountEntry('/system/logs/abc');
  expect(await screen.findByText(/does not exist/i)).toBeTruthy();
  expect(screen.queryByText(/Opening the log entry/i)).toBeNull();
  expect(asked.filter((path) => path.includes('/logs/abc'))).toEqual([]);
});

it('reads the first section when the address holds a section the server would refuse', async () => {
  const { asked } = mountEntry('/system/logs/980011?part=abc');
  await waitFor(() => expect(asked.some((path) => /\/logs\/980011/.test(path))).toBe(true));
  expect(asked.find((path) => /\/logs\/980011/.test(path))).toBe('/api/logs/980011');
  expect(await screen.findByText('Entry #980011')).toBeTruthy();
});

it('still shows the list when the server sends a row with no status, and reads it as Recorded', async () => {
  /* An API that predates the status work - or a half-finished deploy - sends rows without one.
     The screen used to lose itself to "Something went wrong on this screen" over that. */
  const { status: _dropped, ...noStatus } = ROW;
  answer = { ...answer, rows: [noStatus], row_key: undefined };
  mount();
  expect(await screen.findByText('Booking cancelled')).toBeTruthy();
  const row = screen.getByText('Booking cancelled').closest('tr');
  expect(row).toBeTruthy();
  expect(within(row as HTMLElement).getByText('Recorded')).toBeTruthy();
  expect(row?.getAttribute('data-row-tone')).toBe('neutral');
  expect(screen.queryByText(/Something went wrong/i)).toBeNull();
});

it('offers the numbered pages of a small counted search and reaches any of them from the one position', async () => {
  /* A filtered search small enough to travel in the address carries its whole selection in one
     signed position, so its pager reads like every other list's instead of only offering "Next page". */
  answer = { ...answer, total: 311, counted: true, total_pages: 13, cursor: null, previous_cursor: null,
    snapshot: 'snap-signed', has_more: true,
    pagination: { page: 1, per_page: 25, total_pages: 13, from: 1, to: 25, summary: 'Showing 1–25 of 311',
      pages: [1, 2, 3, null, 13], previous_page: null, next_page: 2, per_page_options: [10, 25, 50, 100],
      page_label: 'Page 1 of 13', compact_label: '1' } };
  mount();
  const nav = await screen.findByRole('navigation', { name: 'Pagination' });
  expect(within(nav).getByText('Showing 1–25 of 311')).toBeInTheDocument();
  for (const page of [1, 2, 3, 13]) {
    expect(within(nav).getByRole('button', { name: `Page ${page}` })).toBeInTheDocument();
  }
  await userEvent.click(within(nav).getByRole('button', { name: 'Page 13' }));
  await waitFor(() => {
    const last = asked.filter((a) => a.startsWith('/logs?')).at(-1) ?? '';
    expect(plain(last)).toContain('page=13');
    expect(plain(last)).toContain('after=snap-signed');
  });
});

it('reaches any numbered page of the counted log by its number alone, with no position in the address', async () => {
  answer = { ...answer, total: 5_900_000, counted: true, total_pages: 236_000, cursor: null, previous_cursor: null, has_more: true,
    pagination: { page: 1, per_page: 25, total_pages: 236_000, from: 1, to: 25, summary: 'Showing 1–25 of 5,900,000',
      pages: [1, 2, 3, null, 236_000], previous_page: null, next_page: 2, per_page_options: [10, 25, 50, 100],
      page_label: 'Page 1 of 236,000', compact_label: '1' } };
  mount();
  const nav = await screen.findByRole('navigation', { name: 'Pagination' });
  expect(within(nav).getByText('Showing 1–25 of 5,900,000')).toBeInTheDocument();
  await userEvent.click(within(nav).getByRole('button', { name: 'Page 236000' }));
  await waitFor(() => {
    const last = asked.filter((a) => a.startsWith('/logs?')).at(-1) ?? '';
    expect(last).toContain('page=236000');
    expect(last).not.toContain('after=');
  });
});

it('lays an entry out as what was sent, what came back and what changed, exactly as Node built it', async () => {
  entryExtra = {
    title: 'Choose a time that is still free.', identity_revealed: true, stored_notice: null,
    call: { method: 'POST', path: '/api/payment/stripepayment', status: '422 Not valid', outcome: 'Failed', tone: 'danger', took: '1,234 ms' },
    sections: [
      { key: 'request', title: 'What was sent', description: 'The request the app or the site made, as it was recorded.',
        facts: [{ label: 'Method', value: 'POST' }, { label: 'Address', value: '/api/payment/stripepayment', code: true }],
        groups: [{ title: 'Fields sent', cut: false, empty: 'No fields were sent.', rows: [
          { name: 'space_id', value: '1099', state: '' }, { name: 'comment', value: '', state: 'empty' },
          { name: 'laravel_token', value: 'Hidden when it was recorded', state: 'hidden' }] }] },
      { key: 'response', title: 'What came back', description: 'The answer the server gave.',
        facts: [{ label: 'Result', value: 'Failed', tone: 'danger' }, { label: 'Message', value: 'Choose a time that is still free.' }], groups: [] },
      { key: 'changes', title: 'What changed', description: 'Each value as it was and as it became. Changed values come first.', facts: [], groups: [],
        changed_count: 1, compare: [
          { name: 'price', before: '10', after: '12', before_state: '', after_state: '', changed: true },
          { name: 'name', before: 'Run', after: 'Run', before_state: '', after_state: '', changed: false }] },
    ],
    raw: [{ key: 'after', title: 'The whole record', text: '{\n  "request": {}\n}', json: true }],
    neighbours: { newer: { id: 980012, href: '/system/logs/980012' }, older: null },
    related: [{ label: 'Everything this person did', href: '/system/logs?user_id=42' }],
  };
  mountEntry('/system/logs/980011');
  expect(await screen.findByRole('heading', { level: 1, name: 'Choose a time that is still free.' })).toBeInTheDocument();
  const technical = screen.getByText('Technical details');
  expect(technical.closest('details')).not.toHaveAttribute('open');
  await userEvent.click(technical);
  const line = screen.getByLabelText('The request and its result');
  expect(line).toHaveTextContent('POST');
  expect(line).toHaveTextContent('/api/payment/stripepayment');
  expect(line).toHaveTextContent('422 Not valid · Failed');
  expect(line).toHaveTextContent('1,234 ms');
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
    ['What went wrong', 'What changed', 'What was sent', 'What came back', 'As stored', 'Related activity']);
  const sent = screen.getByRole('region', { name: 'Fields sent' });
  expect(within(sent).getByText('space_id')).toBeInTheDocument();
  expect(within(sent).getByText('1099')).toBeInTheDocument();
  expect(within(sent).getByText('Empty')).toBeInTheDocument();
  expect(within(sent).getByText('Hidden when it was recorded')).toBeInTheDocument();
  const changes = screen.getByRole('table');
  const rows = within(changes).getAllByRole('row').slice(1);
  expect(rows[0]).toHaveAttribute('data-changed', 'true');
  expect(rows[0]).toHaveTextContent('priceChanged1012');
  expect(rows[1]).not.toHaveAttribute('data-changed');
  expect(screen.getByText(/1 of 2 changed/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Newer entry' })).toHaveAttribute('href', '/system/logs/980012');
  expect(screen.queryByRole('link', { name: 'Older entry' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Everything this person did' })).toHaveAttribute('href', '/system/logs?user_id=42');
  expect(screen.getByRole('link', { name: 'Booking #50050' })).toHaveAttribute('href', '/bookings/50');
  /* the stored copy is there, folded away until asked for */
  expect(screen.getByText('The whole record').closest('details')).not.toHaveAttribute('open');
});

it('says why the stored details are missing instead of showing empty cards', async () => {
  entryExtra = { title: 'Booking #50050 was cancelled by the host.', sections: [], raw: [], call: null,
    stored_notice: 'What was sent, what came back and the before and after copies can hold personal details. Enter your access code to see them.' };
  mountEntry('/system/logs/980011');
  expect(await screen.findByText(/Enter your access code to see them/)).toHaveAttribute('role', 'status');
  expect(screen.queryByRole('heading', { level: 2, name: 'Before' })).toBeNull();
  expect(screen.queryByRole('heading', { level: 2, name: 'As stored' })).toBeNull();
});
