import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import CouponDetailPage from '@/modules/coupons/CouponDetailPage';
import CouponFormPage from '@/modules/coupons/CouponFormPage';
import GiftCardDetailPage from '@/modules/gift-cards/GiftCardDetailPage';
import SpaceAlertDetailPage from '@/modules/space-alerts/SpaceAlertDetailPage';

/*
 * Owner, 23 Dec 2026: every view page works the same way. A user, a dog, a review and a media item carry their actions
 * beside the title; a coupon and a space alert kept them in a card of their own beside a nearly empty column.
 */
const COUPON = {
  id: 67, coupon: '•••• ED20', identity: 'masked', discount_liability: 2, coupen_type: 2, discount: 20, start_date: '2026-08-01', end_date: '2027-08-31',
  no_of_coupen_use: 1000, no_of_coupen_use_user: 1000, allUser: 1, allSpace: 1, status: 'active', enabled: true, totalused: 2, users: [], spaces: [],
};
const ALERT = {
  id: 1, user_id: 42, alert_name: 'Weekdays', alert_address: '2000, DAWES POINT, NSW', alert_postcode: '2000', postcode_distance: 50, suburb: 'DAWES POINT', state: 'NSW',
  latitude: null, longitude: null, owner_name: 'Test O••••', owner_email: 'te••••@example.test', identity: 'masked', created_date: null, updated_date: null,
};
const CARD = {
  id: 10, coupen_code: '•••• KPCT', price_cents: 5000, used_cents: 0, remaining_cents: 5000, created: '2026-10-28', expire_date: '2029-10-28', scheduled_date: null, sent_at: '2026-10-28',
  from_first_name: 'Test', from_last_name: '••••', from_email: '••••', to_first_name: 'Test', to_last_name: '', to_email: '••••', occasion: '••••', message: 'A long message for the person who gets the card',
  history: [], history_total: 0, booking_count: 0, history_mismatch_cents: 0, history_pagination: null, can_delete: false, identity_revealed: false, status: 'available',
};
const RECORDS: Record<string, unknown> = { '/coupons/67': COUPON, '/space-alerts/1': ALERT, '/giftcards/10': CARD, '/gift-cards/10': CARD };

let sent: { method: string; path: string; body: unknown }[] = [];
let permissions: `${string}.${string}`[] = [];
beforeEach(() => {
  sent = [];
  permissions = ['discounts.view', 'discounts.edit', 'alerts.view', 'alerts.edit', 'gift_cards.delete'];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://localhost').pathname.replace(/^\/api/, '');
    const method = (init?.method || 'GET').toUpperCase();
    if (method !== 'GET') sent.push({ method, path, body: JSON.parse(String(init?.body ?? 'null')) });
    const data = path === '/auth/me' ? session.user : RECORDS[path] ?? {};
    return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); session.clear(); });

/**
 * Mounts one page at its address, signed in with the permissions of the test.
 *
 * @param path - The address to open.
 * @param route - The route it belongs to.
 * @param page - The page to mount there.
 * @returns The user-event driver.
 */
function open(path: string, route: string, page: React.ReactElement) {
  session.set('tok', { id: 1, name: 'Admin', email: 'admin@example.test', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter([{ path: route, element: page }, { path: '*', element: <p>Another page</p> }], { initialEntries: [path] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return userEvent.setup();
}
const heading = async () => (await screen.findByRole('heading', { level: 1 })).closest('header')!;

describe('Coupon page', () => {
  const show = () => open('/marketing/coupons/67', '/marketing/coupons/:id', <CouponDetailPage />);

  it('carries Edit, Disable and Delete beside the title', async () => {
    const user = show();
    const top = within(await heading());
    expect(top.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/marketing/coupons/67/edit');
    expect(top.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    await user.click(top.getByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(sent).toEqual([{ method: 'PATCH', path: '/coupons/67/status', body: { active: false } }]));
  });

  it('deletes only after the word is typed', async () => {
    const user = show();
    await user.click(within(await heading()).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(sent).toEqual([]);
    await user.type(within(dialog).getByRole('textbox'), 'DELETE');
    await user.click(within(dialog).getByRole('button', { name: 'Delete coupon' }));
    await waitFor(() => expect(sent).toEqual([{ method: 'POST', path: '/coupons/67/delete', body: { confirm: 'DELETE' } }]));
  });

  it('still says that a used coupon is disabled, not deleted', async () => {
    show();
    expect(await screen.findByText(/has been used cannot be deleted/)).toBeInTheDocument();
  });

  it('shows no action to an admin who may only look', async () => {
    permissions = ['discounts.view'];
    show();
    const top = within(await heading());
    expect(top.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(top.queryByRole('button', { name: /Disable|Delete/ })).toBeNull();
  });
});

describe('Space alert page', () => {
  it('carries Edit and Delete beside the title, and deletes only after the word is typed', async () => {
    const user = open('/marketing/space-alerts/1', '/marketing/space-alerts/:id', <SpaceAlertDetailPage />);
    const top = within(await heading());
    expect(top.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/marketing/space-alerts/1/edit');
    await user.click(top.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'DELETE');
    expect(sent).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Delete alert' }));
    await waitFor(() => expect(sent).toEqual([{ method: 'POST', path: '/space-alerts/1/delete', body: { confirm: 'DELETE' } }]));
  });
});

describe('Gift card page', () => {
  it('names its edit button like every other record and gives the message the full width', async () => {
    open('/marketing/gift-cards/10', '/marketing/gift-cards/:id', <GiftCardDetailPage />);
    expect(within(await heading()).getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/marketing/gift-cards/10/edit');
    expect(screen.getByText(CARD.message).closest('div')).toHaveClass(/factWide/);
  });
});

it('the cards of the coupon form share one grid, so no corner of it is left empty', async () => {
  open('/marketing/coupons/new', '/marketing/coupons/new', <CouponFormPage />);
  const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!;
  await screen.findByRole('heading', { name: 'Coupon value' });
  expect(card('Checkout behaviour').parentElement).toBe(card('Coupon value').parentElement);
});
