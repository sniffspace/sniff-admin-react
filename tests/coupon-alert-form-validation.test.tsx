import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import CouponFormPage from '@/modules/coupons/CouponFormPage';
import GiftCardFormPage from '@/modules/gift-cards/GiftCardFormPage';
import SpaceAlertFormPage from '@/modules/space-alerts/SpaceAlertFormPage';

/*
 * Owner rule, 3 Dec 2026: a validation message sits directly under its own field, every problem is shown
 * at once, and the first field at fault takes focus. The coupon and space alert forms showed one loose
 * line at the end of the form, one problem at a time, and marked no field (found 22 Dec 2026).
 */

vi.mock('@/modules/spaces/GoogleAddressField', () => ({
  GoogleAddressField: ({ error, onSelect }: { error?: string; onSelect: (value: unknown) => void }) => <div>
    <button type="button" onClick={() => onSelect({ address: '10 High Street, Perth WA 6000, Australia', suburb: 'Perth', state: 'WA', postcode: '6000', latitude: -31.95, longitude: 115.86 })}>Choose Google address</button>
    {error ? <p role="alert">{error}</p> : null}
  </div>,
}));

const calls: { method: string; path: string }[] = [];
let failWith: { status: number; body: Record<string, unknown> } | null = null;
beforeEach(() => {
  calls.length = 0;
  failWith = null;
  session.set('tok', { id: 1, name: 'Admin', email: 'admin@example.test', role: { id: 1, name: 'Administrator' }, permissions: ['alerts.edit', 'discounts.edit'], avatar: 'A' });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '');
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ method, path });
    if (method !== 'GET' && failWith) return new Response(JSON.stringify(failWith.body), { status: failWith.status, headers: { 'content-type': 'application/json' } });
    const options = { rows: [{ id: 42, label: 'Customer #42', detail: 'Masked details' }], total: 1, page: 1, perPage: 20 };
    const data = path === '/auth/me' ? session.user : path.startsWith('/space-alerts/options/customers') ? options : method === 'GET' ? {} : { id: 77 };
    return new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data }), { status: 200, headers: { 'content-type': 'application/json' } });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); session.clear(); });

/**
 * Mounts one form at its "new" address.
 *
 * @param path - The address to open.
 * @param page - The form to mount there.
 * @returns The user-event driver for the mounted form.
 */
function open(path: string, page: React.ReactElement) {
  const router = createMemoryRouter([{ path, element: page }, { path: '*', element: <p>Saved</p> }], { initialEntries: [path] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return userEvent.setup();
}
const writes = () => calls.filter((call) => call.method !== 'GET');

describe('Add coupon', () => {
  it('shows every problem under its own field at once, focuses the first and sends nothing', async () => {
    const user = open('/marketing/coupons/new', <CouponFormPage />);
    await user.click(await screen.findByRole('button', { name: 'Save coupon' }));
    const code = screen.getByLabelText(/Coupon code/);
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code).toHaveAccessibleDescription(expect.stringContaining('Please enter a coupon code.'));
    expect(screen.getByText('Please select a start date.')).toBeInTheDocument();
    expect(screen.getByText('Please select an end date.')).toBeInTheDocument();
    await waitFor(() => expect(code).toHaveFocus());
    expect(writes()).toEqual([]);
  });

  it('refuses a use limit that is negative or not a whole number under that field (the browser no longer checks it)', async () => {
    const user = open('/marketing/coupons/new', <CouponFormPage />);
    const total = await screen.findByLabelText(/Total use limit/);
    const each = screen.getByLabelText(/Uses per customer/);
    /* A pasted value: the keyboard alone cannot put a minus sign into this number box. */
    fireEvent.change(total, { target: { value: '-3' } });
    fireEvent.change(each, { target: { value: '1.5' } });
    await user.click(screen.getByRole('button', { name: 'Save coupon' }));
    expect(total).toHaveAttribute('aria-invalid', 'true');
    expect(total).toHaveAccessibleDescription(expect.stringContaining('Enter the total uses as a whole number, 0 or more.'));
    expect(each).toHaveAccessibleDescription(expect.stringContaining('Enter the uses per customer as a whole number, 0 or more.'));
    expect(writes()).toEqual([]);
  });

  it('clears a field\'s message when that field is changed, and keeps the others', async () => {
    const user = open('/marketing/coupons/new', <CouponFormPage />);
    await user.click(await screen.findByRole('button', { name: 'Save coupon' }));
    await user.type(screen.getByLabelText(/Coupon code/), 'SUMMER10');
    expect(screen.queryByText('Please enter a coupon code.')).toBeNull();
    expect(screen.getByLabelText(/Coupon code/)).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('Please select a start date.')).toBeInTheDocument();
  });

  it('marks the customer picker when "Selected customers" has nobody chosen', async () => {
    const user = open('/marketing/coupons/new', <CouponFormPage />);
    await user.selectOptions(await screen.findByLabelText('Customer scope'), 'Selected customers');
    await user.click(screen.getByRole('button', { name: 'Save coupon' }));
    const picker = screen.getByRole('button', { name: /Select customers/ });
    expect(picker).toHaveAttribute('data-invalid', 'true');
    expect(picker).toHaveAccessibleDescription('Select at least one customer.');
  });
});

describe('Add gift card', () => {
  it('moves focus to the first field at fault', async () => {
    const user = open('/marketing/gift-cards/new', <GiftCardFormPage />);
    await user.click(await screen.findByRole('button', { name: 'Create gift card' }));
    const first = document.querySelector<HTMLElement>('form [aria-invalid="true"]');
    expect(first).not.toBeNull();
    await waitFor(() => expect(first).toHaveFocus());
    expect(writes()).toEqual([]);
  });
});

describe('Add space alert', () => {
  it('shows every problem under its own field at once, focuses the first and sends nothing', async () => {
    const user = open('/marketing/space-alerts/new', <SpaceAlertFormPage />);
    await user.click(await screen.findByRole('button', { name: 'Save alert' }));
    const picker = screen.getByRole('button', { name: /Select customer/ });
    expect(picker).toHaveAttribute('data-invalid', 'true');
    expect(picker).toHaveAccessibleDescription('Please select a customer.');
    const name = screen.getByRole('textbox', { name: /Alert name/ });
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveAccessibleDescription(expect.stringContaining('Please enter an alert name of at least 3 characters.'));
    expect(screen.getByText('Please enter a suburb or postcode.')).toBeInTheDocument();
    await waitFor(() => expect(picker).toHaveFocus());
    expect(writes()).toEqual([]);
  });

  it('puts a refusal that names a field under that field, and leaves no loose line in the form', async () => {
    failWith = { status: 400, body: { success: '0', type: 'validation', message: 'That alert name is not allowed.', data: { field: 'alert_name' } } };
    const user = open('/marketing/space-alerts/new', <SpaceAlertFormPage />);
    await screen.findByRole('button', { name: 'Save alert' });
    const name = screen.getByRole('textbox', { name: /Alert name/ });
    await user.type(name, 'Perth garden');
    await user.click(screen.getByRole('button', { name: 'Choose Google address' }));
    await user.click(screen.getByRole('button', { name: /Select customer/ }));
    await user.click(await screen.findByRole('checkbox', { name: /Customer #42/ }));
    await user.click(screen.getByRole('button', { name: 'Save alert' }));
    await waitFor(() => expect(writes()).toEqual([{ method: 'POST', path: '/space-alerts' }]));
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(name).toHaveAccessibleDescription(expect.stringContaining('That alert name is not allowed.'));
    expect(screen.getAllByText('That alert name is not allowed.')).toHaveLength(1);
    expect(screen.queryByText('Saved')).toBeNull();
  });
});
