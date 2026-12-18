import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminRouter } from '@/app/AdminRouter';
import { AuthContext } from '@/context/useAuth';
import RolesPage from '@/modules/access/RolesPage';
import RoleEditorPage from '@/modules/access/RoleEditorPage';
import type { AuthState, Permission } from '@/types';

afterEach(() => vi.unstubAllGlobals());

const rights: Permission[] = ['admins.view', 'roles.edit', 'admins.edit', 'dogs.view', 'dogs.edit', 'spaces.view'];
const role = {
  id: 7, name: 'Operations', permissions: ['admins.view', 'roles.edit', 'dogs.view', 'spaces.view'],
  access_level: 'admin', access_type: 'selected', full_access: false, users: 3, updated_date: null,
};

/**
 * Opens the role screens with a limited manager and an isolated permission catalogue.
 * @param path - Initial list or editor address.
 * @param permissions - Permissions of the signed-in manager.
 * @returns The role changes submitted to the simulated service.
 */
function openRoles(path: string, permissions = rights) {
  const writes: { name: string; permissions: Permission[]; full_access?: boolean }[] = [];
  const actor: AuthState = {
    isSignedIn: true,
    user: { id: 91, name: 'Team manager', avatar: 'TM', email: '', role: { id: 7, name: role.name }, permissions },
    can: (...keys) => keys.every(key => permissions.includes(key)),
    canAny: (...keys) => keys.some(key => permissions.includes(key)),
    refresh: async () => {}, signOut: async () => {},
  };
  const catalogue = [...rights, 'dogs.delete'].map(key => ({ key, assignable: true, full_access_only: false }));
  const rows = [role, { ...role, id: 8, name: 'Support team', users: 1, permissions: ['dogs.view'] }];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, options: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const body = options.body ? JSON.parse(String(options.body)) : {};
    if (options.method === 'PUT' || options.method === 'POST') writes.push(body);
    const data = url.pathname.endsWith('/roles') && !options.body
      ? {
        rows: !url.searchParams.has('search') ? rows : url.searchParams.get('search') === 'SUPPort' ? [rows[1]] : [],
        available: rows.length, total: !url.searchParams.has('search') ? 2 : url.searchParams.get('search') === 'SUPPort' ? 1 : 0,
        catalogue,
      }
      : { role: { ...role, ...body }, catalogue };
    return Response.json({ success: '1', type: 'ok', message: 'Done', data });
  });
  const router = createMemoryRouter([
    { path: '/roles', element: <RolesPage /> },
    { path: '/roles/:id', element: <RoleEditorPage /> },
  ], { initialEntries: [path] });
  render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={actor}>
    <AdminRouter router={router} />
  </AuthContext.Provider></QueryClientProvider>);
  return writes;
}

it('keeps the global and module checkboxes in sync without changing protected permissions', async () => {
  const writes = openRoles('/roles/7');
  await screen.findByDisplayValue(role.name);
  const all = screen.getByLabelText('Select all editable permissions');
  const dogs = screen.getByLabelText('Select all in Dogs');
  expect(all).toBePartiallyChecked();
  expect(dogs).toBePartiallyChecked();
  fireEvent.click(dogs);
  expect(dogs).toBeChecked();
  expect(all).toBePartiallyChecked();
  fireEvent.click(all);
  expect(all).toBeChecked();
  expect(screen.getByLabelText(/Delete dogs/)).not.toBeChecked();
  expect(screen.getByLabelText(/Delete dogs/)).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/^See dogs/));
  expect(all).toBePartiallyChecked();
  expect(dogs).toBePartiallyChecked();
  fireEvent.click(all);
  fireEvent.click(all);
  expect(all).not.toBeChecked();
  expect(all).not.toBePartiallyChecked();
  expect(screen.getByLabelText(/^See admin users and roles/)).toBeChecked();
  expect(screen.getByLabelText(/^Change what each role may do/)).toBeChecked();
  const save = screen.getByRole('button', { name: 'Save and close' });
  await act(async () => { save.click(); });
  expect(writes).toEqual([{ name: role.name, full_access: false, permissions: ['admins.view', 'roles.edit'] }]);
  expect(await screen.findByText('Support team')).toBeVisible();
});

it('limits bulk changes to filtered permissions while retaining choices from other modules', async () => {
  const writes = openRoles('/roles/7');
  await screen.findByDisplayValue(role.name);
  fireEvent.change(screen.getByLabelText('Module'), { target: { value: 'Dogs' } });
  const shown = screen.getByLabelText('Select all shown permissions');
  expect(shown).toBePartiallyChecked();
  fireEvent.click(shown);
  expect(shown).toBeChecked();
  fireEvent.click(shown);
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(screen.getByLabelText('Select all in Spaces')).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Save role' }));
  await waitFor(() => expect(writes[0]?.permissions).toEqual(['spaces.view', 'admins.view', 'roles.edit']));
  expect(await screen.findByText('All changes saved.')).toBeVisible();
});

it('selects assignable permissions on a new role without enabling full access', async () => {
  const writes = openRoles('/roles/new');
  const name = await screen.findByLabelText(/Role name/);
  fireEvent.change(name, { target: { value: 'Care team' } });
  const all = screen.getByLabelText('Select all editable permissions');
  expect(all).not.toBeChecked();
  fireEvent.click(all);
  expect(screen.getByLabelText('Select all in Dogs')).toBeChecked();
  const save = screen.getByRole('button', { name: 'Save and close' });
  await act(async () => { save.click(); });
  expect(writes).toHaveLength(1);
  expect(writes[0]?.name).toBe('Care team');
  expect(writes[0]?.full_access).toBeUndefined();
  expect(writes[0]?.permissions.slice().sort()).toEqual([...rights].sort());
  expect(await screen.findByText('Support team')).toBeVisible();
});

it('keeps read-only roles searchable without showing any bulk or save actions', async () => {
  openRoles('/roles/7', ['admins.view']);
  await screen.findByDisplayValue(role.name);
  expect(screen.queryByLabelText(/^Select all/)).toBeNull();
  expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Find a permission'), { target: { value: 'dogs.view' } });
  expect(screen.getByLabelText(/^See dogs/)).toBeDisabled();
  expect(screen.queryByLabelText(/^See spaces/)).toBeNull();
});

it('finds role names without changing access and clears an empty search', async () => {
  openRoles('/roles', ['admins.view']);
  await screen.findByText('Support team');
  const search = screen.getByRole('searchbox', { name: 'Search roles' });
  expect(search).toHaveAttribute('maxlength', '100');
  fireEvent.change(search, { target: { value: '  SUPPort  ' } });
  expect(await screen.findByText('Showing 1 of 2 roles')).toBeVisible();
  expect(screen.queryByText('Operations')).toBeNull();
  expect(screen.getByRole('link', { name: /Support team.*View permissions/ })).toHaveAttribute('href', '/roles/8');
  expect(screen.queryByRole('link', { name: 'New role' })).toBeNull();
  fireEvent.change(search, { target: { value: '<no match>' } });
  expect(await screen.findByText('No matching roles')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(await screen.findByText('Operations')).toBeVisible();
  expect(screen.getByText('Support team')).toBeVisible();
  expect(search).toHaveFocus();
});
