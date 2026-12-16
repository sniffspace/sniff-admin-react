import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminRouter } from '@/app/AdminRouter';
import { AuthContext } from '@/context/useAuth';
import RoleEditorPage from '@/modules/access/RoleEditorPage';
import type { AuthState, Permission } from '@/types';

afterEach(() => vi.unstubAllGlobals());

/**
 * Opens a synthetic role whose two configuration permissions share one action.
 * @param held - Permissions available to the signed-in administrator.
 * @returns Requests submitted by the editor.
 */
function mountRole(held: Permission[]) {
  const writes: { permissions: Permission[] }[] = [];
  const actor: AuthState = {
    isSignedIn: true,
    user: { id: 8, name: 'Test manager', avatar: 'TM', email: '', role: { id: 1, name: 'Team' }, permissions: held },
    can: (...keys) => keys.every(key => held.includes(key)),
    canAny: (...keys) => keys.some(key => held.includes(key)),
    refresh: async () => {}, signOut: async () => {},
  };
  const catalogue = [
    { key: 'dogs.view', assignable: true, full_access_only: false },
    { key: 'settings.view', assignable: true, full_access_only: false, linked_permissions: ['settings.edit'] },
    { key: 'settings.edit', assignable: true, full_access_only: false, linked_permissions: ['settings.view'] },
  ];
  const role = { id: 7, name: 'Operator', permissions: ['dogs.view'], access_type: 'selected', full_access: false, users: 1 };
  vi.stubGlobal('fetch', async (_url: string, options: RequestInit) => {
    const body = options.body ? JSON.parse(String(options.body)) : {};
    if (options.method === 'PUT') writes.push(body);
    return Response.json({ success: '1', type: 'ok', message: 'Done', data: { role: { ...role, ...body }, catalogue } });
  });
  const router = createMemoryRouter([{ path: '/roles/:id', element: <RoleEditorPage /> }], { initialEntries: ['/roles/7'] });
  render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={actor}>
    <AdminRouter router={router} />
  </AuthContext.Provider></QueryClientProvider>);
  return writes;
}

const rights: Permission[] = ['admins.view', 'roles.edit', 'dogs.view', 'settings.view', 'settings.edit'];

it('shows the linked configuration grant before saving and clears both even when filtered', async () => {
  const writes = mountRole(rights);
  const view = await screen.findByRole('checkbox', { name: /^See general configuration/ });
  const edit = screen.getByRole('checkbox', { name: /^Change general configuration/ });
  fireEvent.click(view);
  expect(edit).toBeChecked();
  expect(view).toHaveAccessibleName(/Change general configuration/);
  const search = screen.getByRole('searchbox', { name: 'Find a permission' });
  fireEvent.change(search, { target: { value: 'settings.edit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear shown in Config' }));
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByRole('checkbox', { name: /^See general configuration/ })).not.toBeChecked();
  fireEvent.click(screen.getByRole('checkbox', { name: /^Change general configuration/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save role' }));
  await waitFor(() => expect(writes[0]?.permissions).toEqual(['dogs.view', 'settings.view', 'settings.edit']));
  expect(await screen.findByText('All changes saved.')).toBeVisible();
});

it('locks a linked pair if the manager lacks one of the two permissions', async () => {
  mountRole(rights.filter(key => key !== 'settings.edit'));
  expect(await screen.findByRole('checkbox', { name: /^See general configuration/ })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /^Change general configuration/ })).toBeDisabled();
  expect(screen.getByRole('checkbox', { name: /^See dogs/ })).toBeEnabled();
});
