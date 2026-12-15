import { paging } from './paging-fixtures';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import { toast } from '@/hooks/useToast';
import { ToastViewport } from '@/components/common/Toast';
import AdminUsersPage from '@/modules/access/AdminUsersPage';
import RolesPage from '@/modules/access/RolesPage';
import RoleEditorPage from '@/modules/access/RoleEditorPage';
import { PERMISSIONS } from '@/data/permissions';
import type { Permission } from '@/types';

const ALL = PERMISSIONS.map((p) => p.key);
const me = (permissions: Permission[] = ALL) => ({
  id: 1,
  name: 'Admin Owner',
  email: 'o@x',
  role: { id: 1, name: 'Administrator' },
  permissions,
  avatar: 'AO',
});

const CATALOGUE = ALL.map((key) => ({ key, assignable: !['bookings.refund', 'chat.view'].includes(key), full_access_only: ['bookings.refund', 'chat.view'].includes(key) }));
const ROLES = [
  { id: 1, name: 'Administrator', access_level: 'all', access_type: 'all', full_access: true, permissions: ALL, users: 2, updated_date: null },
  { id: 7, name: 'Operator', access_level: 'admin', access_type: 'selected', full_access: false, permissions: ['spaces.view', 'bookings.view'], users: 1, updated_date: null },
];
const ADMINS = [
  { id: 1, firstname: 'Admin', lastname: 'O****', email: 'pd***@g****.com', role: { id: 1, name: 'Administrator' }, active: '1', is_2fa_enable: '0', last_login_time: '2026-10-24T03:05:00Z' },
  { id: 3, firstname: 'Opal', lastname: 'R****', email: 'op***@g****.com', role: { id: 7, name: 'Operator' }, active: '1', is_2fa_enable: '1', last_login_time: null },
];

type Call = { method: string; path: string; body: Record<string, unknown> | undefined };
let calls: Call[];
let answer: (call: Call) => { status: number; body: unknown };
const ok = (data: unknown) => ({ status: 200, body: { success: '1', message: 'Done', type: 'ok', data } });
const failed = (status: number, type: string, message: string) => ({ status, body: { success: '0', type, message } });

beforeEach(() => {
  calls = [];
  toast._reset();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const call = { method: init?.method ?? 'GET', path: url.pathname.replace(/^\/api/, '') + url.search, body: init?.body ? JSON.parse(String(init.body)) : undefined };
      calls.push(call);
      const out = answer(call);
      return new Response(JSON.stringify(out.body), { status: out.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

function mount(path: string, element: React.ReactNode, routePath: string, permissions?: Permission[]) {
  session.set('tok', me(permissions));
  const router = createMemoryRouter(
    [
      { path: routePath, element },
      { path: '/roles', element: <p>Roles list</p> },
    ],
    { initialEntries: [path] },
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Suspense fallback={null}>
          <RouterProvider router={router} />
        </Suspense>
        <ToastViewport />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const defaultAnswer = (call: Call) => {
  if (call.path === '/auth/me') return ok(me());
  if (call.path.startsWith('/roles') && call.method === 'GET') return ok({ rows: ROLES, catalogue: CATALOGUE });
  if (call.path.startsWith('/admins') && call.method === 'GET') return ok({ rows: ADMINS, pagination: paging(1, 25, 2, 2), total: 2, page: 1, per_page: 25, total_pages: 1 });
  return ok({});
};

describe('Admin users', () => {
  it('lists admins with role, status and email-code badges; the server receives the URL filters', async () => {
    answer = defaultAnswer;
    mount('/admins?role_id=7&active=1', <AdminUsersPage />, '/admins');
    expect(await screen.findByText('Opal R****')).toBeInTheDocument();
    expect(screen.getByText('You')).toBeInTheDocument();
    const listCall = calls.find((c) => c.path.startsWith('/admins'))!;
    expect(listCall.path).toContain('role_id=7');
    expect(listCall.path).toContain('active=1');
    expect(screen.getByText(/Showing 1–2 of 2/)).toBeInTheDocument();
  });

  it('deactivating asks first, names the person, sends active "0" and shows a toast', async () => {
    answer = (call) => (call.method === 'PATCH' ? ok({ ...ADMINS[1], active: '0' }) : defaultAnswer(call));
    mount('/admins', <AdminUsersPage />, '/admins');
    await screen.findByText('Opal R****');
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 3' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Deactivate/ }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/Opal R\*\*\*\* will be signed out/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH' && c.path === '/admins/3')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ active: '0' });
    expect(await screen.findByText('Opal R**** has been deactivated.')).toBeInTheDocument();
  });

  it('your own row offers no deactivate or remove', async () => {
    answer = defaultAnswer;
    mount('/admins', <AdminUsersPage />, '/admins');
    await screen.findByText('Opal R****');
    await userEvent.click(screen.getByRole('button', { name: 'Actions for row 1' }));
    expect(screen.queryByRole('menuitem', { name: /Deactivate/ })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: /Remove admin access/ })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /Edit/ })).toBeInTheDocument();
  });

  it('give admin access: checks the form, then shows the server refusal next to the field it names', async () => {
    answer = (call) =>
      call.method === 'POST' && call.path === '/admins'
        ? { status: 404, body: { success: '0', type: 'not_found', message: 'There is no active account with id 999.', data: { field: 'user_id' } } }
        : defaultAnswer(call);
    mount('/admins', <AdminUsersPage />, '/admins');
    await userEvent.click(await screen.findByRole('button', { name: 'Give admin access' }));
    await userEvent.click(screen.getByRole('button', { name: 'Give access' }));
    expect(screen.getByText('Enter the account ID.')).toBeInTheDocument();
    expect(screen.getByText('Choose a role.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Account ID/), '99a9');
    expect(screen.getByLabelText(/Account ID/)).toHaveValue('999');
    await userEvent.selectOptions(screen.getByLabelText(/^Role/), '7');
    await userEvent.click(screen.getByRole('button', { name: 'Give access' }));
    expect(await screen.findByText('There is no active account with id 999.')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ user_id: 999, roll_id: 7 });
  });

  it('without admins.edit there are no write buttons', async () => {
    answer = (call) => (call.path === '/auth/me' ? ok(me(['admins.view'])) : defaultAnswer(call));
    mount('/admins', <AdminUsersPage />, '/admins', ['admins.view']);
    await screen.findByText('Opal R****');
    expect(screen.queryByRole('button', { name: 'Give admin access' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Actions for row 3' })).toBeNull();
  });
});

describe('Roles', () => {
  it('the list shows each role with people and permission counts', async () => {
    answer = defaultAnswer;
    mount('/roles-list', <RolesPage />, '/roles-list');
    expect(await screen.findByText('Operator')).toBeInTheDocument();
    expect(screen.getByText('Full access')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`1 person · 2 of ${ALL.length} permissions`))).toBeInTheDocument();
  });

  it('editor: full-access-only permissions are locked, ticking works, and Save sends exactly the chosen keys', async () => {
    answer = (call) => {
      if (call.path === '/roles/7' && call.method === 'GET') return ok({ role: ROLES[1], catalogue: CATALOGUE });
      if (call.path === '/roles/7' && call.method === 'PUT') return ok({ role: { ...ROLES[1], permissions: call.body!.permissions } });
      return defaultAnswer(call);
    };
    mount('/roles/7', <RoleEditorPage />, '/roles/:id');
    const spacesView = await screen.findByRole('checkbox', { name: /See spaces/ });
    expect(spacesView).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Refund a booking/ })).toBeDisabled();
    expect(screen.getAllByText(/Full-access roles only/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/old admin|space_list/i)).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Find a permission' })).toBeVisible();

    await userEvent.click(screen.getByRole('checkbox', { name: /See dogs/ }));
    await userEvent.click(spacesView);
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save role' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ name: 'Operator', full_access: false, permissions: ['dogs.view', 'bookings.view'] });
    expect(await screen.findByText('Role “Operator” has been saved.')).toBeInTheDocument();
  });

  it('editor: a refused save shows the server message; a bad name is caught before sending', async () => {
    answer = (call) => {
      if (call.path === '/roles/7' && call.method === 'GET') return ok({ role: ROLES[1], catalogue: CATALOGUE });
      if (call.method === 'PUT') return failed(409, 'last_full_access', 'At least one active full-access administrator must remain.');
      return defaultAnswer(call);
    };
    mount('/roles/7', <RoleEditorPage />, '/roles/:id');
    const name = await screen.findByLabelText(/Role name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Ops <b>');
    await userEvent.click(screen.getByRole('button', { name: 'Save role' }));
    expect(screen.getByText(/letters, numbers, spaces/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    await userEvent.clear(name);
    await userEvent.type(name, 'Ops Team');
    await userEvent.click(screen.getByRole('button', { name: 'Save role' }));
    expect(await screen.findByText('At least one active full-access administrator must remain.')).toBeInTheDocument();
  });

  it('editor: leaving with unsaved changes asks first; staying keeps the edits, leaving leaves', async () => {
    answer = (call) => (call.path === '/roles/7' && call.method === 'GET' ? ok({ role: ROLES[1], catalogue: CATALOGUE }) : defaultAnswer(call));
    mount('/roles/7', <RoleEditorPage />, '/roles/:id');
    const dogs = await screen.findByRole('checkbox', { name: /See dogs/ });
    await userEvent.click(dogs);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Leave without saving?')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('checkbox', { name: /See dogs/ })).toBeChecked();
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    /* ...and choosing Leave really leaves (possible now that tests/setup.ts handles jsdom's AbortSignal). */
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    expect(await screen.findByText('Roles list')).toBeInTheDocument();
  });
});
