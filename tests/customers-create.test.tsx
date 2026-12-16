import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import CustomersPage from '@/modules/customers/CustomersPage';
import CustomerNewPage from '@/modules/customers/CustomerNewPage';
import type { Permission } from '@/types';

const permissions: Permission[] = ['customers.view', 'customers.create'];

const options = {
  limits: { name: 50, firstname_bytes: 47, email: 191, mobile: 20, abn: 11, business_name: 100 },
  states: [{ value: 'NSW', label: 'New South Wales' }],
  blocked_words: { name: ['admin', 'support'], free_text: ['government'] },
};

/**
 * Opens Users against a private in-memory session and intercepts all requests.
 *
 * @param grants - Permissions granted to the administrator.
 * @param pathname - Initial address.
 * @returns Recorded requests and the router.
 */
function open(grants = permissions, pathname = '/customers') {
  session.set('fixture', { id: 3, name: 'Editor', email: 'editor@example.org',
    role: { id: 2, name: 'Editor' }, permissions: grants, avatar: 'E' });
  const calls: { path: string; body?: Record<string, unknown> }[] = [];
  const fixture = { rejected: '', status: 422 };
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const path = new URL(input, 'http://localhost').pathname.replace(/^\/api/, '');
    calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (init?.method === 'POST' && path === '/customers' && fixture.rejected) {
      return Response.json({ success: '0', type: 'validation', message: 'Check this value.', data: { field: fixture.rejected } }, { status: fixture.status });
    }
    const data = path === '/auth/me' ? session.user : path === '/customers/create-options' ? options
      : path === '/customers' && init?.method === 'POST' ? { id: 701 } : { rows: [], total: 0, page: 1, total_pages: 1, per_page: 25 };
    return Response.json({ success: '1', type: 'ok', message: 'OK', data });
  }));
  const router = createMemoryRouter([
    { path: '/customers', element: <CustomersPage /> },
    { path: '/customers/new', element: <CustomerNewPage /> },
    { path: '/customers/:id', element: <p>Customer record</p> },
  ], { initialEntries: [pathname] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthProvider><RouterProvider router={router} /><ToastViewport /></AuthProvider></QueryClientProvider>);
  return { fixture, router, calls, writes: () => calls.filter(call => call.body) };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  session.clear();
  toast._reset();
});

it('Users links authorised operators to the admin form without waiting for the account list or sending anything', async () => {
  const { writes } = open([...permissions, 'customers.edit', 'customers.export']);
  expect(await screen.findByRole('link', { name: 'New user' })).toHaveAttribute('href', '/customers/new');
  const registration = screen.getByRole('button', { name: 'Registration link' });
  expect(registration).toHaveAttribute('aria-label', 'Registration link');
  expect(registration).toHaveAttribute('title', 'Registration link');
  expect(screen.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
  expect(writes()).toEqual([]);
});

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Create customer' }));

/**
 * Fills the required profile details using the default communication preference.
 *
 * @returns A promise that resolves when the form has loaded.
 */
async function details() {
  await screen.findByLabelText(/First name/);
  fill(/First name/, 'Renée');
  fill(/Last name/, 'Jones');
  fill(/Email address/, 'New@Example.com');
  fill(/Phone number/, '0412 345 678');
  fill(/State/, 'NSW');
  fill(/How will they use/, 'both');
  fill(/Account type/, '2');
}

it('direct navigation by an editor without the create grant reads no form options', async () => {
  const { calls } = open(['customers.edit', 'customers.view'], '/customers/new');
  expect(await screen.findByText(/Your role cannot create customers/)).toBeVisible();
  expect(screen.queryByLabelText(/First name/)).toBeNull();
  expect(calls.some(call => call.path.startsWith('/customers'))).toBe(false);
});

it('a blank or blocked form shows all the field errors, focuses the first and sends nothing', async () => {
  const { writes } = open(permissions, '/customers/new');
  const first = await screen.findByLabelText(/First name/);
  save();
  await waitFor(() => expect(first).toHaveFocus());
  expect(first).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(/Last name/)).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(/State/)).toHaveAttribute('aria-invalid', 'true');
  fill(/First name/, 'R');
  expect(first).toHaveFocus();
  await details();
  fill(/First name/, 'Support');
  fill(/Account type/, '1');
  fill(/Business name/, 'Government');
  fill(/ABN/, '1234567890');
  save();
  expect(screen.getByLabelText(/Business name/)).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(/ABN/)).toHaveAttribute('aria-invalid', 'true');
  expect(first).toHaveAttribute('aria-invalid', 'true');
  expect(writes()).toEqual([]);
});

it('the customer form has no email code step and no extra requests while completing the profile', async () => {
  const { calls, writes } = open(permissions, '/customers/new');
  await details();
  expect(screen.queryByRole('button', { name: /send.*code|resend/i })).toBeNull();
  expect(screen.queryByLabelText(/verification code/i)).toBeNull();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.getByLabelText(/Email address/)).toHaveAttribute('maxlength', '191');
  expect(screen.getByLabelText(/Email address/)).toHaveAttribute('placeholder', 'e.g. name@example.com');
  expect(screen.getByLabelText(/News & Offers/)).not.toBeChecked();
  expect(screen.getByText(/customer has agreed to receive/i)).toBeVisible();
  expect(screen.getByText(/Account & Service Updates/)).toBeVisible();
  expect(calls.some(call => call.path === '/identity-access')).toBe(false);
  expect(calls.filter(call => call.path.startsWith('/customers')).map(call => call.path)).toEqual(['/customers/create-options']);
  expect(writes()).toEqual([]);
});

it('double submission creates a single customer directly with the visitor profile and opens the record', async () => {
  const { router, writes } = open(permissions, '/customers/new');
  await details();
  save();
  save();
  expect(writes()).toEqual([
    { path: '/customers', body: {
      firstname: 'Renée', lastname: 'Jones', email: 'new@example.com', mobile: '0412 345 678',
      state: 'NSW', account_type: 'both', user_type: '2', abn: '', business_name: '', is_newsletter: 0,
    } },
  ]);
  await waitFor(() => expect(router.state.location.pathname).toBe('/customers/701'));
});

it('the visitor email rules reject malformed addresses and concealed records before submit', async () => {
  const { writes } = open(permissions, '/customers/new');
  await details();
  for (const value of ['', 'masked***@example.com', '.lead@example.com', 'end.@example.com', 'two..dots@example.com',
    'bad@-host.example', 'bad@host-.example', 'bad@domain.x', 'bad@domain.123', 'bad@domain..com',
    'x'.repeat(65) + '@example.com', 'email@' + 'x'.repeat(64) + '.com', '<script>@example.com']) {
    fill(/Email address/, value);
    save();
    expect(screen.getByLabelText(/Email address/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Email address/)).toHaveFocus();
  }
  expect(writes()).toEqual([]);
});

it('business details retain explicit customer opt-in and submit the pasted ABN without spaces', async () => {
  const { router, writes } = open(permissions, '/customers/new');
  await details();
  fill(/Account type/, '1');
  fill(/Business name/, 'West Lawn');
  fireEvent.paste(screen.getByLabelText(/ABN/), { clipboardData: { getData: () => '01 234 567 890' } });
  fill(/How will they use/, 'space');
  fireEvent.click(screen.getByLabelText(/News & Offers/));
  save();
  expect(writes()).toHaveLength(1);
  expect(writes()[0]?.body).toMatchObject({ account_type: 'space', user_type: '1', business_name: 'West Lawn', abn: '01234567890', is_newsletter: 1 });
  await waitFor(() => expect(router.state.location.pathname).toBe('/customers/701'));
});

it('switching to a personal account discards hidden business data from the request', async () => {
  const { router, writes } = open(permissions, '/customers/new');
  await details();
  fill(/Account type/, '1');
  fill(/Business name/, 'West Lawn');
  fill(/ABN/, '01234567890');
  fill(/Account type/, '2');
  fill(/How will they use/, 'dog');
  save();
  expect(writes()[0]?.body).toMatchObject({ account_type: 'dog', user_type: '2', abn: '', business_name: '' });
  await waitFor(() => expect(router.state.location.pathname).toBe('/customers/701'));
});

it.each([['mobile', /Phone number/], ['email', /Email address/]] as const)(
  'a duplicate %s preserves the profile and focuses the rejected contact field', async (field, label) => {
    const { fixture, writes, router } = open(permissions, '/customers/new');
    fixture.rejected = field;
    fixture.status = 409;
    await details();
    fill(/Account type/, '1');
    fill(/Business name/, 'West Lawn');
    fill(/ABN/, '01234567890');
    fireEvent.click(screen.getByLabelText(/News & Offers/));
    save();
    await waitFor(() => expect(screen.getByLabelText(label)).toHaveFocus());
    expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Business name/)).toHaveValue('West Lawn');
    expect(screen.getByLabelText(/First name/)).toHaveValue('Renée');
    expect(screen.getByLabelText(/News & Offers/)).toBeChecked();
    expect(writes()).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/customers/new');
    fixture.rejected = '';
    fill(label, field === 'mobile' ? '0491 570 006' : 'other+name@example.com');
    save();
    await waitFor(() => expect(router.state.location.pathname).toBe('/customers/701'));
    expect(writes()).toHaveLength(2);
  },
);

it('leaving a changed profile asks before discarding and sends nothing', async () => {
  const { router, writes } = open(permissions, '/customers/new');
  await details();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const prompt = screen.getByRole('alertdialog', { name: 'Leave without saving?' });
  fireEvent.click(within(prompt).getByRole('button', { name: 'Leave' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/customers'));
  expect(writes()).toEqual([]);
});

it('a first name too large for the encrypted sign-in store and a malformed mobile fail before submit', async () => {
  const { writes } = open(permissions, '/customers/new');
  await details();
  fill(/First name/, 'é'.repeat(24));
  fill(/Phone number/, '0412+345+678');
  save();
  expect(screen.getByLabelText(/First name/)).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText(/Phone number/)).toHaveAttribute('aria-invalid', 'true');
  expect(writes()).toEqual([]);
});
