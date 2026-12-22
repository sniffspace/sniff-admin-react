import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import ProfilePage from '@/modules/profile/ProfilePage';

/* The admin's own profile (old myAdmin's "update profile", owner 26 Nov 2026). */
const MASKED = {
  id: 1, firstname: 'Rohit', lastname: 'A****', email: 'ro***@e******.com', username: 'rohit_admin', phone: '0298765432', mobile: '04******78',
  fax: '', address: '1 Main St', suburb: 'Sydney', state: 'NSW', country_id: 13, postcode: '2000', identity: 'masked',
};
const REAL = { ...MASKED, lastname: 'Arora', email: 'rohit@example.com', mobile: '0412345678', identity: 'ok' };
const LIMITS = { firstname: 50, lastname: 50, username: 30, phone: 10, fax: 10, address: 60, suburb: 45, state: 50, postcode: 4, password: 128 };
const COUNTRIES = [{ id: 13, name: 'Australia' }, { id: 99, name: 'New Zealand' }];
const PASSWORD = 'Brisk7!Wombat-Hq';

type Call = { method: string; path: string; body?: Record<string, unknown> };
let calls: Call[];
let profile: Record<string, unknown>;
let putReply: { status: number; message: string; type: string; data: unknown };

beforeEach(() => {
  calls = [];
  profile = { ...MASKED };
  putReply = { status: 200, message: 'Saved - Name.', type: 'admin_profile_saved', data: { changed: ['firstname'] } };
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
      const open = profile.identity === 'ok';
      if (path === '/auth/me') body.data = session.user;
      else if (path === '/identity-access') body.data = open ? { status: 'open', revealed: true, expires_in_seconds: 1500, reveal_minutes: 29 } : { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 29 };
      else if (call.method === 'GET' && path === '/profile') body.data = { profile, countries: COUNTRIES, limits: LIMITS, identity_revealed: open, notice: null };
      else if (call.method === 'PUT' && path === '/profile') {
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

function mount() {
  /* A role with no permissions at all: the profile is every admin's own. */
  session.set('tok', { id: 1, name: 'Rohit A****', email: 'ro***@e******.com', role: { id: 7, name: 'Viewer' }, permissions: [], avatar: 'R' });
  const router = createMemoryRouter([{ path: '/profile', element: <ProfilePage /> }], { initialEntries: ['/profile'] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
}
const puts = () => calls.filter((c) => c.method === 'PUT');
const field = (name: RegExp) => screen.getByRole('textbox', { name });

describe('My profile', () => {
  it('before the code: your values; the masked surname and mobile read-only with the code bar; the email never editable', async () => {
    mount();
    expect(await screen.findByRole('heading', { name: 'My profile' })).toBeInTheDocument();
    expect(field(/^Name/)).toHaveValue('Rohit');
    expect(field(/^Username/)).toHaveValue('rohit_admin');
    expect(field(/^Phone/)).toHaveValue('0298765432');
    expect(field(/^Postcode/)).toHaveValue('2000');
    expect(screen.getByRole('combobox', { name: /Country/ })).toHaveValue('13');
    expect(screen.getByText('A****')).toBeInTheDocument();
    expect(screen.getByText('04******78')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /Surname/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Mobile/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Email/ })).toBeNull();
    expect(screen.getByText('ro***@e******.com')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^New password/)).toBeNull();
    expect(await screen.findByRole('button', { name: 'Show real details' })).toBeInTheDocument();
    expect(screen.getByText(/Enter your access code to change your surname, mobile or password/)).toBeInTheDocument();
    expect(field(/^Name/)).toHaveAttribute('maxLength', '50');
    expect(field(/^Address/)).toHaveAttribute('maxLength', '60');
  });

  it('saving sends exactly the page’s own fields - never the surname, mobile, password or email while masked - and refreshes the header', async () => {
    mount();
    await userEvent.clear(await screen.findByRole('textbox', { name: /^Name/ }));
    await userEvent.type(field(/^Name/), 'Rohan');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Country/ }), '99');
    const meBefore = calls.filter((c) => c.path === '/auth/me').length;
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]!.body).toEqual({ firstname: 'Rohan', username: 'rohit_admin', phone: '0298765432', fax: '', address: '1 Main St', suburb: 'Sydney', state: 'NSW', country_id: 99, postcode: '2000' });
    expect(await screen.findByText('Profile saved')).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path === '/auth/me').length).toBeGreaterThan(meBefore));
  });

  it('old myAdmin’s checks stop the request, with the server’s own words, on the right field', async () => {
    mount();
    const username = await screen.findByRole('textbox', { name: /^Username/ });
    await userEvent.clear(username);
    await userEvent.type(username, 'abc');
    await userEvent.clear(field(/^Phone/));
    await userEvent.type(field(/^Phone/), '123');
    await userEvent.clear(field(/^Postcode/));
    await userEvent.type(field(/^Postcode/), '12');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Username must have at least 6 characters.')).toBeInTheDocument();
    expect(screen.getByText('Phone must be 10 digits long.')).toBeInTheDocument();
    expect(screen.getByText('Postcode must be 4 digits.')).toBeInTheDocument();
    expect(field(/^Username/)).toHaveAttribute('aria-invalid', 'true');
    expect(field(/^Username/)).toHaveFocus();
    expect(puts()).toHaveLength(0);
    await userEvent.clear(field(/^Username/));
    await userEvent.type(field(/^Username/), '_rohit1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Username should not start with an underscore (_).')).toBeInTheDocument();
    expect(puts()).toHaveLength(0);
  });

  it('after the code: surname, mobile and a new password can be changed; the new password must be confirmed first', async () => {
    profile = { ...REAL };
    mount();
    const surname = await screen.findByRole('textbox', { name: /^Surname/ });
    expect(surname).toHaveValue('Arora');
    expect(field(/^Mobile/)).toHaveValue('0412345678');
    expect(screen.getByText('rohit@example.com')).toBeInTheDocument();
    await userEvent.clear(surname);
    await userEvent.type(surname, 'Sharma');
    await userEvent.type(screen.getByLabelText(/^New password/), PASSWORD);
    await userEvent.type(screen.getByLabelText(/^Confirm new password/), 'Brisk7!Wombat-Hx');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Confirm password must be the same as the new password.')).toBeInTheDocument();
    expect(puts()).toHaveLength(0);
    await userEvent.clear(screen.getByLabelText(/^Confirm new password/));
    await userEvent.type(screen.getByLabelText(/^Confirm new password/), PASSWORD);
    putReply = { status: 200, message: 'Saved - Surname, Password.', type: 'admin_profile_saved', data: { changed: ['lastname', 'password'] } };
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(puts()[0]!.body).toMatchObject({ lastname: 'Sharma', mobile: '0412345678', password: PASSWORD, confirm_password: PASSWORD });
    await waitFor(() => expect(screen.getByLabelText(/^New password/)).toHaveValue(''));
    expect(screen.getByLabelText(/^Confirm new password/)).toHaveValue('');
  });

  it('the password rule is checked on the page with the same words, before anything is sent', async () => {
    profile = { ...REAL };
    mount();
    const field = await screen.findByLabelText(/^New password/);
    expect(field).toHaveAttribute('maxlength', '128');
    expect(screen.getByText('Use 16 to 128 characters with an uppercase letter, a lowercase letter, a digit and a special character. No spaces.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Rules for a new password' })).toBeInTheDocument();
    /* Each refusal in the server's own words, and nothing sent: too short, too plain, then the admin's own surname. */
    for (const [typed, message] of [
      ['Abcde1!x', 'Password must have at least 16 characters.'],
      ['brisk7!wombat-hq', 'Password must have at least one uppercase letter, one lowercase letter, one digit and one special character.'],
      [`${REAL.lastname}7!Wombat-Hq9`, 'Password cannot contain the account\'s name or email address.'],
    ] as const) {
      await userEvent.clear(field);
      await userEvent.clear(screen.getByLabelText(/^Confirm new password/));
      await userEvent.type(field, typed);
      await userEvent.type(screen.getByLabelText(/^Confirm new password/), typed);
      await userEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(puts()).toHaveLength(0);
  });

  it('a server refusal lands on its own field; “nothing changed” is a plain note, not an error', async () => {
    profile = { ...REAL };
    putReply = { status: 400, message: 'Mobile number already linked to another account. Please use a different number.', type: 'validation', data: { field: 'mobile' } };
    mount();
    const mobile = await screen.findByRole('textbox', { name: /^Mobile/ });
    await userEvent.clear(mobile);
    await userEvent.type(mobile, '0498765432');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(field(/^Mobile/)).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getAllByText('Mobile number already linked to another account. Please use a different number.').length).toBeGreaterThan(0);

    putReply = { status: 400, message: 'Nothing has changed.', type: 'validation', data: null };
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Nothing to save')).toBeInTheDocument();
  });
});
