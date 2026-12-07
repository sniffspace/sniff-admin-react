// CHANGE-2826 - the sidebar lights exactly ONE item: the longest module path that
// matches the address. On /bookings/calendar that is "Booking calendar" alone (the
// owner saw "Bookings" lit too); a record page lights its list; the dashboard only at "/".
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import Sidebar from '@/components/layout/Sidebar';
import type { Permission } from '@/types';

const ALL: Permission[] = ['dashboard.view', 'bookings.view', 'finance.view', 'spaces.view', 'customers.view', 'incidents.list'];

function mount(path: string) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: ALL, avatar: 'A' });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <Sidebar collapsed={false} onCollapse={() => {}} mobileOpen={false} onMobileClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
/* The session check the shell makes on mount; nothing else is fetched here. */
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data: session.user }), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

/* The <aside aria-label="Main navigation"> is the landmark; the links inside it are the menu. */
const lit = async () => {
  const aside = await screen.findByRole('complementary', { name: 'Main navigation' });
  return within(aside)
    .getAllByRole('link')
    .filter((a) => a.getAttribute('aria-current') === 'page')
    .map((a) => a.textContent?.trim());
};

describe('Sidebar: one lit item', () => {
  it('shows the injury report icon on the active incident reports link', async () => {
    mount('/incident-reports');
    const link = await screen.findByRole('link', { name: 'Guest Injury Incident Reports' });
    expect(link.querySelector('svg.lucide-clipboard-plus')).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-current', 'page');
  });
  it('the booking calendar lights only "Booking calendar"', async () => {
    mount('/bookings/calendar');
    expect(await lit()).toEqual(['Booking calendar']);
  });
  it('a booking record lights "Bookings"', async () => {
    mount('/bookings/47062');
    expect(await lit()).toEqual(['Bookings']);
  });
  it('a nested page lights its own list; the dashboard only at the root', async () => {
    mount('/customers/501');
    expect(await lit()).toEqual(['Customers']);
  });
  it('a page whose menu item is hidden (Host payouts, owner 27 Nov) lights nothing', async () => {
    mount('/finance/payouts/501');
    expect(await lit()).toEqual([]);
  });
  it('Host completed payments is lit on its list and on a host month opened from it (owner, 3 Dec 2026)', async () => {
    mount('/finance/payouts/completed?month=9&year=2026');
    expect(await lit()).toEqual(['Host completed payments']);
  });
  it('a host month opened from Host completed payments keeps that item lit', async () => {
    mount('/finance/payouts/completed/501?month=9&year=2026');
    expect(await lit()).toEqual(['Host completed payments']);
  });
  it('the dashboard is lit at "/" and nowhere else', async () => {
    mount('/');
    expect(await lit()).toEqual(['Dashboard']);
  });
  it('a page outside the menu lights nothing', async () => {
    mount('/nowhere');
    expect(await lit()).toEqual([]);
  });
});
