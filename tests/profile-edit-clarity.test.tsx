import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import CustomerEditPage from '@/modules/customers/CustomerEditPage';
import { customerKeys } from '@/modules/customers/api';
import ProfilePage from '@/modules/profile/ProfilePage';
import { profileKeys } from '@/modules/profile/api';

const masked = { id: 71, identity: 'masked', firstname: 'Alex', lastname: 'B****', mobile: '04******06', email: 'a***@e***.org',
  username: 'alex_admin', state: 'NSW', account_type: 'dog', user_type: 'personal', abn: '', business_name: '',
  phone: '', fax: '', address: '', suburb: '', country_id: 1, postcode: '' };
const open = { ...masked, identity: 'ok', lastname: 'Banks', mobile: '0491570006', email: 'alex@example.org' };
const limits = { firstname: 50, lastname: 50, username: 30, phone: 10, fax: 10, address: 60, suburb: 45, state: 50, postcode: 4, password: 30 };

/**
 * Opens a real profile screen with isolated customer, identity and administrator fixtures.
 *
 * @param self - Whether to load the signed-in administrator's profile.
 * @param revealed - Whether protected values are available initially.
 * @param refused - Field rejected by the simulated server.
 * @returns Helpers for changing visibility and observing writes.
 */
function start(self = false, revealed = false, refused = 'mobile') {
  const path = self ? '/profile' : '/customers/71/edit';
  let record = revealed ? open : masked;
  const writes: Record<string, unknown>[] = [];
  session.set('fixture', { id: 71, name: 'Alex', email: masked.email, role: { id: 2, name: 'Editor' },
    permissions: ['customers.view', 'customers.edit'], avatar: 'A' });
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost').pathname.replace(/^\/api/, '');
    if (init?.method === 'PUT') {
      writes.push(JSON.parse(String(init.body)));
      const message = refused === 'mobile' ? 'Check the mobile number.' : 'Check the selected option.';
      return Response.json({ success: '0', type: 'validation', message, data: { field: refused } }, { status: 400 });
    }
    const data = url === '/auth/me' ? session.user : url === '/identity-access'
      ? { status: record === open ? 'open' : 'closed', revealed: record === open, expires_in_seconds: 900, reveal_minutes: 30 }
      : url === '/profile' ? { profile: record, countries: [{ id: 1, name: 'Australia' }], limits }
      : url === '/customers/72' ? { customer: { ...open, id: 72, firstname: 'Casey', lastname: 'Hill', state: 'WA' } } : { customer: record };
    return Response.json({ success: '1', type: 'ok', message: 'OK', data });
  }));
  const router = createMemoryRouter([
    { path: '/customers/:id/edit', element: <CustomerEditPage /> },
    { path: '/profile', element: <ProfilePage /> },
  ], { initialEntries: [path] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return { writes, router, switchIdentity: async (reveal: boolean) => {
    record = reveal ? open : masked;
    await act(async () => { await client.invalidateQueries({ queryKey: self ? profileKeys.me : customerKeys.one(71) }); });
  } };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.clear();
  toast._reset();
});

it('customer edit refreshes protected fields after access changes, preserving the selected state', async () => {
  const { switchIdentity, writes } = start();
  const state = await screen.findByLabelText('State');
  fireEvent.change(state, { target: { value: 'VIC' } });
  await switchIdentity(true);
  expect(await screen.findByRole('textbox', { name: /Surname/ })).toHaveValue('Banks');
  expect(screen.getByLabelText('Mobile')).toHaveValue('0491570006');
  expect(screen.getByLabelText('State')).toHaveValue('VIC');
  fireEvent.change(screen.getByLabelText(/First name/), { target: { value: 'Pending' } });
  await switchIdentity(false);
  await waitFor(() => expect(screen.getByLabelText(/First name/)).toBeDisabled());
  expect(screen.getByLabelText(/First name/)).toHaveValue('Alex');
  expect(screen.queryByDisplayValue('Banks')).toBeNull();
  expect(screen.getByLabelText('State')).toHaveValue('VIC');
  expect(writes).toEqual([]);
});

it('opening another customer with the same access level never reuses the first customer’s form', async () => {
  const { router, writes } = start(false, true);
  expect(await screen.findByLabelText('Surname')).toHaveValue('Banks');
  await act(async () => { await router.navigate('/customers/72/edit'); });
  expect(await screen.findByLabelText('Surname')).toHaveValue('Hill');
  expect(screen.getByLabelText(/First name/)).toHaveValue('Casey');
  expect(screen.getByLabelText('State')).toHaveValue('WA');
  expect(writes).toEqual([]);
});

it('customer edit explains the two separate choices and only warns when saving would remove business details', async () => {
  start(false, true);
  expect(await screen.findByRole('heading', { name: 'Customer details' })).toBeVisible();
  expect(screen.getByRole('group', { name: 'Account type' })).toBeVisible();
  expect(screen.getByRole('group', { name: 'How do they use SniffSpace?' })).toBeVisible();
  expect(screen.queryByText(/clears the business name/i)).toBeNull();
  fireEvent.click(screen.getByLabelText('Business'));
  expect(screen.getByLabelText(/ABN/)).toHaveAttribute('inputmode', 'numeric');
  expect(screen.getByLabelText(/Business name/)).toBeRequired();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByLabelText(/Business name/)).toHaveFocus());
});

it('a server field error on customer edit restores keyboard focus without losing the entered value', async () => {
  const { writes } = start(false, true);
  const mobile = await screen.findByLabelText('Mobile');
  fireEvent.change(mobile, { target: { value: '0491570007' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mobile).toHaveFocus());
  expect(mobile).toHaveAccessibleDescription(/Check the mobile number/);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ mobile: '0491570007' });
});

it.each([['account_type', 'Both'], ['user_type', 'Personal']])('a rejected %s option focuses the selected radio and announces the reason', async (field, choice) => {
  start(false, true, field);
  const radio = await screen.findByRole('radio', { name: choice });
  fireEvent.click(radio);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(radio).toHaveAccessibleDescription('Check the selected option.'));
  expect(radio).toHaveFocus();
  expect(radio).not.toHaveAttribute('aria-invalid');
});

it('My profile groups protected contact details apart from editable admin details and preserves drafts when access changes', async () => {
  const { switchIdentity, writes } = start(true);
  const details = await screen.findByRole('region', { name: 'Admin details' });
  const username = within(details).getByRole('textbox', { name: /Username/ });
  expect(username).toBeRequired();
  expect(username).toHaveAttribute('placeholder', 'e.g. alex_smith');
  expect(within(details).getByLabelText(/^Name/)).toHaveAttribute('placeholder', 'e.g. John');
  expect(screen.getByRole('region', { name: 'Sign-in details' })).toHaveTextContent(masked.email);
  expect(screen.queryByLabelText(/^New password/)).toBeNull();
  fireEvent.change(username, { target: { value: 'new_admin' } });
  await switchIdentity(true);
  const password = await screen.findByLabelText(/^New password/);
  expect(password).toHaveAttribute('autocomplete', 'new-password');
  expect(screen.getByLabelText(/^Surname/)).toHaveValue(open.lastname);
  expect(screen.getByRole('textbox', { name: /Username/ })).toHaveValue('new_admin');
  await switchIdentity(false);
  await waitFor(() => expect(screen.queryByLabelText(/^New password/)).toBeNull());
  expect(screen.queryByDisplayValue(open.mobile)).toBeNull();
  expect(screen.getByRole('textbox', { name: /Username/ })).toHaveValue('new_admin');
  expect(writes).toEqual([]);
});
