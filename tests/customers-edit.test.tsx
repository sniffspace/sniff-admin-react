import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import CustomerDetailPage from '@/modules/customers/CustomerDetailPage';
import CustomerEditPage from '@/modules/customers/CustomerEditPage';
import type { Permission } from '@/types';

const CUSTOMER = {
  id: 501,
  firstname: 'Sarah',
  lastname: "O'Brien",
  email: 'sarah.obrien@gmail.com',
  mobile: '0412345678',
  identity: 'ok',
  state: 'WA',
  account_type: 'both',
  account_label: 'Dog owner and host',
  user_type: 'personal',
  sign_in: 'Apple',
  active: '1',
  deleted: false,
  deletion_permanent_at: null,
  verified: false,
  flags: { mobileverification: '1', emailverification: '1', idverification: '0', isgreenidverified: '1' },
  is_2fa_enable: '1',
  newsletter: true,
  profile_completed: true,
  created_date: '2026-09-02T10:00:00.000Z',
  last_login_time: null,
  suburb: 'Perth',
  postcode: '6000',
  gender: '',
  business_name: '',
  abn: '',
  profile_completed_at: null,
  updated_date: null,
};
const META = {
  active: { label: 'Account', on: 'Active', off: 'Deactivated' },
  emailverification: { label: 'Email verified', on: 'Verified', off: 'Not verified' },
  mobileverification: { label: 'Mobile verified', on: 'Verified', off: 'Not verified' },
  idverification: { label: 'ID verified', on: 'Verified', off: 'Not verified' },
  isgreenidverified: { label: 'Address verified (GreenID)', on: 'Verified', off: 'Not verified' },
};
const COUNTS = { dogs: { total: 0, active: 0 }, spaces: { total: 0, live: 0 }, bookings_as_guest: { upcoming: 0, cancelled: 0, completed: 0 }, bookings_as_host: { upcoming: 0, cancelled: 0, completed: 0 } };

type Call = { method: string; path: string; body?: Record<string, unknown> };
let calls: Call[];
let customer: typeof CUSTOMER & Record<string, unknown>;
let putReply: { status: number; message: string; type: string; data: unknown };

beforeEach(() => {
  calls = [];
  customer = { ...CUSTOMER };
  putReply = { status: 200, message: 'Saved', type: 'customer_edited', data: { id: 501, changed: ['lastname', 'mobile'] } };
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const path = url.pathname.replace(/^\/api/, '') + url.search;
      const call = { method: init?.method ?? 'GET', path, body: init?.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      let status = 200;
      let body: Record<string, unknown> = { success: '1', message: 'ok', type: 'ok', data: {} };
      if (path === '/auth/me') body.data = session.user;
      else if (call.method === 'GET' && path === '/customers/501') body.data = { customer, counts: COUNTS, flag_meta: META, notice: null };
      else if (call.method === 'GET' && path.startsWith('/customers/501/messages')) body.data = { channel: 'email', rows: [], next_before: null };
      else if (call.method === 'PUT') {
        status = putReply.status;
        body = { success: status < 400 ? '1' : '0', message: putReply.message, type: putReply.type, data: putReply.data };
      }
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(path: string, permissions: Permission[] = ['customers.view', 'customers.edit', 'customers.delete']) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions, avatar: 'A' });
  const router = createMemoryRouter(
    [
      { path: '/customers/:id', element: <CustomerDetailPage /> },
      { path: '/customers/:id/edit', element: <CustomerEditPage /> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return router;
}
const put = () => calls.filter((c) => c.method === 'PUT');

describe('Customer edit', () => {
  it('the record has an Edit button that opens the edit page with the real values filled in', async () => {
    const router = mount('/customers/501');
    await userEvent.click(await screen.findByRole('link', { name: 'Edit' }));
    expect(router.state.location.pathname).toBe('/customers/501/edit');
    expect(await screen.findByLabelText(/First name/)).toHaveValue('Sarah');
    expect(screen.getByLabelText(/Surname/)).toHaveValue("O'Brien");
    expect(screen.getByLabelText(/Mobile/)).toHaveValue('0412345678');
    expect(screen.getByLabelText(/State/)).toHaveValue('WA');
    expect(screen.getByText('sarah.obrien@gmail.com')).toBeInTheDocument();
    expect(screen.getByText(/Only the customer can change it/)).toBeInTheDocument();
    expect(screen.queryByText(/\*\*\*/)).toBeNull();
  });

  it('save sends the form, shows what changed, and goes back to the view page (replace)', async () => {
    const router = mount('/customers/501/edit');
    const last = await screen.findByLabelText(/Surname/);
    await userEvent.clear(last);
    await userEvent.type(last, 'Nguyen');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/customers/501'));
    expect(put()).toHaveLength(1);
    expect(put()[0]!.body).toEqual({ firstname: 'Sarah', lastname: 'Nguyen', mobile: '0412345678', state: 'WA', account_type: 'both', user_type: '2', abn: '', business_name: '' });
    expect(await screen.findByText('Changed: Surname, Mobile.')).toBeInTheDocument();
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('save with no change still goes back to the view page, with a plain note', async () => {
    putReply = { status: 400, message: 'Nothing has changed.', type: 'validation', data: null };
    const router = mount('/customers/501/edit');
    await screen.findByLabelText(/First name/);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/customers/501'));
    expect(await screen.findByText('Nothing to save')).toBeInTheDocument();
  });

  it('the server’s refusal lands on its field and the page stays', async () => {
    putReply = { status: 400, message: 'Mobile number already linked to another account. Please use a different number.', type: 'validation', data: { field: 'mobile' } };
    const router = mount('/customers/501/edit');
    const mobile = await screen.findByLabelText(/Mobile/);
    await userEvent.clear(mobile);
    await userEvent.type(mobile, '0498 765 432');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findAllByText('Mobile number already linked to another account. Please use a different number.')).not.toHaveLength(0);
    expect(screen.getByLabelText(/Mobile/)).toHaveAttribute('aria-invalid', 'true');
    expect(router.state.location.pathname).toBe('/customers/501/edit');
  });

  it('quick checks stop an empty first name and a business without ABN or name before any request', async () => {
    mount('/customers/501/edit');
    const first = await screen.findByLabelText(/First name/);
    await userEvent.clear(first);
    await userEvent.click(screen.getByLabelText('Business'));
    expect(await screen.findByLabelText(/Business name/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Please enter the first name.')).toBeInTheDocument();
    expect(screen.getByText('Please enter the 11-digit ABN number.')).toBeInTheDocument();
    expect(screen.getByText('Please enter the business name.')).toBeInTheDocument();
    expect(put()).toHaveLength(0);
  });

  it('business details are sent when Business is chosen', async () => {
    mount('/customers/501/edit');
    await userEvent.click(await screen.findByLabelText('Business'));
    await userEvent.type(screen.getByLabelText(/Business name/), 'Paws & Co');
    await userEvent.type(screen.getByLabelText(/ABN/), '12345678901');
    await userEvent.click(screen.getByRole('radio', { name: 'Host (lists spaces)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(put()).toHaveLength(1));
    expect(put()[0]!.body).toMatchObject({ user_type: '1', business_name: 'Paws & Co', abn: '12345678901', account_type: 'space' });
  });

  it('when the sign-in service cannot be read: surname and mobile are not shown or sent, first name is locked, other fields still save', async () => {
    customer = { ...CUSTOMER, identity: 'unavailable', lastname: null, mobile: null, email: null } as never;
    mount('/customers/501/edit');
    expect(await screen.findByText(/could not be read, so the surname, mobile and first name cannot be changed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/First name/)).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: /Surname/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText(/State/), 'VIC');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(put()).toHaveLength(1));
    expect(put()[0]!.body).not.toHaveProperty('lastname');
    expect(put()[0]!.body).not.toHaveProperty('mobile');
    expect(put()[0]!.body).toMatchObject({ state: 'VIC' });
  });

  it('before the access code (masked): first name, surname and mobile wait for the code - the first name is locked too, as the server refuses it (26 Nov 2026)', async () => {
    customer = { ...CUSTOMER, identity: 'masked', lastname: 'O******', mobile: '04******78', email: 'sa***@e****.com' } as never;
    mount('/customers/501/edit');
    expect(await screen.findByText(/Select Show and enter your access code to edit the name and mobile/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/First name/)).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: /Surname/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText(/State/), 'VIC');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(put()).toHaveLength(1));
    expect(put()[0]!.body).not.toHaveProperty('lastname');
    expect(put()[0]!.body).not.toHaveProperty('mobile');
    expect(put()[0]!.body).toMatchObject({ state: 'VIC', firstname: 'Sarah' });
  });

  /* Found 22 Dec 2026: an account that never finished signing up has no first name. The field is locked until
     the access code, so its "Please enter the first name." stopped every save of the other details. */
  it('an account stored with no first name: the locked, empty name does not stop the other details saving', async () => {
    customer = { ...CUSTOMER, firstname: '', identity: 'masked', lastname: null, mobile: null, email: 'sa***@e****.com' } as never;
    mount('/customers/501/edit');
    expect(await screen.findByLabelText(/First name/)).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText(/State/), 'VIC');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(put()).toHaveLength(1));
    expect(screen.queryByText('Please enter the first name.')).toBeNull();
    expect(put()[0]!.body).toMatchObject({ state: 'VIC', firstname: '' });
  });

  it('with the real details shown, a name that was never stored may stay empty; a stored name still may not be emptied', async () => {
    customer = { ...CUSTOMER, firstname: '' } as never;
    mount('/customers/501/edit');
    expect(await screen.findByLabelText(/First name/)).toBeEnabled();
    await userEvent.selectOptions(screen.getByLabelText(/State/), 'VIC');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(put()).toHaveLength(1));
    expect(put()[0]!.body).toMatchObject({ state: 'VIC', firstname: '' });
  });

  it('leaving with unsaved changes asks first; Cancel without changes just goes back', async () => {
    const router = mount('/customers/501/edit');
    await userEvent.type(await screen.findByLabelText(/First name/), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Leave without saving?');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(router.state.location.pathname).toBe('/customers/501/edit');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/customers/501'));
    expect(put()).toHaveLength(0);
  });

  it('no Edit button and no edit page without customers.edit; a deleted account cannot be edited', async () => {
    mount('/customers/501', ['customers.view']);
    await screen.findByRole('heading', { name: "Sarah O'Brien" });
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
  });

  it('the edit page itself refuses a role without customers.edit and a deleted account', async () => {
    mount('/customers/501/edit', ['customers.view']);
    expect(await screen.findByText('Your role cannot edit customers.')).toBeInTheDocument();
  });

  it('a deleted account shows a plain message instead of the form', async () => {
    customer = { ...CUSTOMER, deleted: true } as never;
    mount('/customers/501/edit');
    expect(await screen.findByText('This account has been deleted, so it can no longer be edited.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
