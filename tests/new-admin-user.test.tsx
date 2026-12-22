import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import AdminUsersPage from '@/modules/access/AdminUsersPage';
import NewAdminUserPage from '@/modules/access/NewAdminUserPage';
import type { Permission } from '@/types';
import { paging } from './paging-fixtures';

const roles = [
  { id: 1, name: 'Owner', permissions: ['roles.edit'], full_access: true },
  { id: 4, name: 'Staff', permissions: ['admins.view'], full_access: false },
];
const responseWait = { timeout: 10000 };
let writes: { path: string; body: Record<string, unknown> }[];
let permissions: Permission[];
let rejectEmail = false;
const identity = () => ({ id: 98, name: 'Test', email: 't**@e**.test', role: { id: 3, name: 'Manager' }, permissions, avatar: 'TE' });

beforeEach(() => {
  permissions = ['admins.view', 'admins.edit'];
  rejectEmail = false;
  writes = [];
  toast._reset();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '');
    if (init?.method === 'POST') writes.push({ path, body: JSON.parse(String(init.body)) });
    if (path === '/admins/verification' && rejectEmail) {
      return Response.json({ success: '0', message: 'That email is already registered.', type: 'duplicate', data: { field: 'email' } }, { status: 409 });
    }
    const data = path === '/auth/me' ? identity()
      : path === '/roles' ? { rows: roles, catalogue: [] }
      : path === '/admins/verification' ? { challenge_id: 'b'.repeat(64), expires_in_seconds: 600, resend_after_seconds: 60 }
      : path === '/admins/new' ? { id: 810 }
      : path === '/admins/candidates' ? { rows: [{ id: 714, label: 'Ann S****', detail: 'an*@e******.test' }], identity_revealed: false }
      : path === '/admins' ? { rows: [], total: 0, page: 1, per_page: 25, total_pages: 1, pagination: paging(1, 25, 0, 0) }
      : { revealed: false, expires_in_seconds: 0 };
    return Response.json({ success: '1', data, type: 'ok', message: 'Done' });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); session.clear(); toast._reset(); });

/**
 * Mounts the two separate routes with a test session and an isolated cache.
 * @param {string} path - Initial route.
 * @returns {QueryClient} Cache to inspect for retained credentials.
 */
function mount(path = '/admins/new') {
  session.set('local-admin-test', identity());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/admins', element: <AdminUsersPage /> },
    { path: '/admins/new', element: <NewAdminUserPage /> },
  ], { initialEntries: [path] });
  render(<QueryClientProvider client={client}><AuthProvider><RouterProvider router={router} /></AuthProvider></QueryClientProvider>);
  return client;
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('requires explicit email proof, an assignable role and matching passwords, with no automatic sends', async () => {
  const client = mount();
  await screen.findByRole('option', { name: 'Staff' }, responseWait);
  expect(screen.queryByRole('option', { name: 'Owner' })).toBeNull();
  const submit = screen.getByRole('button', { name: 'Create admin user' });
  fireEvent.click(submit);
  expect(writes).toHaveLength(0);
  expect(screen.getByLabelText(/First name/)).toHaveAttribute('maxlength', '50');
  fill(/First name/, 'Anne');
  fill(/Surname/, "O'Neill");
  fill(/^Email address/, 'Anne@example.test');
  fill(/^Role/, '4');
  /* The 16-character rule, in the server's own words, before any code is asked for (owner, 22 Dec 2026). */
  expect(screen.getByLabelText(/^Password/)).toHaveAttribute('maxlength', '128');
  expect(screen.getByRole('list', { name: 'Rules for a new password' })).toBeInTheDocument();
  for (const [typed, message] of [
    ['Example-Only1', 'Password must have at least 16 characters.'],
    ['example-only-123', 'Password must have at least one uppercase letter, one lowercase letter, one digit and one special character.'],
    ['Anne-Wombat7!Hq#x', 'Password cannot contain the account\'s name or email address.'],
  ] as const) {
    fill(/^Password/, typed);
    fill(/^Confirm password/, typed);
    fireEvent.click(submit);
    expect(screen.getByText(message)).toBeInTheDocument();
  }
  expect(writes).toHaveLength(0);
  fill(/^Password/, 'Example-Only-123');
  fill(/^Confirm password/, 'different');
  const send = screen.getByRole('button', { name: 'Send email code' });
  fireEvent.click(send);
  fireEvent.click(send);
  await screen.findByLabelText(/Verification code/, {}, responseWait);
  expect(writes).toEqual([{ path: '/admins/verification', body: { email: 'anne@example.test' } }]);
  fill(/Verification code/, '123456');
  fireEvent.click(submit);
  expect(writes).toHaveLength(1);
  fill(/^Confirm password/, 'Example-Only-123');
  fireEvent.click(submit);
  fireEvent.click(submit);
  await screen.findByRole('heading', { name: 'Admin users' }, responseWait);
  expect(writes).toHaveLength(2);
  expect(writes[1]).toEqual({ path: '/admins/new', body: {
    firstname: 'Anne', lastname: "O'Neill", email: 'anne@example.test', password: 'Example-Only-123',
    roll_id: 4, challenge_id: 'b'.repeat(64), verification_code: '123456',
  } });
  expect(client.getMutationCache().getAll()).toHaveLength(0);
});

it('invalidates proof after changing the address and leaves an existing email untouched', async () => {
  mount();
  await screen.findByRole('option', { name: 'Staff' }, responseWait);
  fill(/^Email address/, 'anne@example.test');
  fireEvent.click(screen.getByRole('button', { name: 'Send email code' }));
  await screen.findByLabelText(/Verification code/, {}, responseWait);
  fill(/^Email address/, 'existing@example.test');
  expect(screen.queryByLabelText(/Verification code/)).toBeNull();
  rejectEmail = true;
  fireEvent.click(screen.getByRole('button', { name: 'Send email code' }));
  expect(await screen.findByText('That email is already registered.', {}, responseWait)).toBeInTheDocument();
  expect(writes.every(item => item.path === '/admins/verification')).toBe(true);
});

it('uses an existing masked account selection only for an explicit ID-based grant', async () => {
  mount('/admins');
  expect(await screen.findByRole('link', { name: 'New admin user' }, responseWait)).toHaveAttribute('href', '/admins/new');
  fireEvent.click(await screen.findByRole('button', { name: 'Give admin access' }, responseWait));
  const dialog = within(screen.getByRole('dialog'));
  fill(/Search existing accounts/, 'Ann');
  fireEvent.click(await dialog.findByRole('button', { name: /Ann S\*+/ }, responseWait));
  expect(dialog.getByLabelText(/^Account ID/)).toHaveValue('714');
  fill(/^Role/, '4');
  expect(writes).toHaveLength(0);
  fireEvent.click(dialog.getByRole('button', { name: 'Give access' }));
  await waitFor(() => expect(writes).toEqual([{ path: '/admins', body: { user_id: 714, roll_id: 4 } }]));
});

it('rejects a view-only session opening the new admin route', async () => {
  permissions = ['admins.view'];
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(/permission/i);
  expect(screen.queryByLabelText(/^Password/)).toBeNull();
  expect(writes).toHaveLength(0);
});
