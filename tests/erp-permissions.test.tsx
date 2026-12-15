import { afterEach, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RequirePermission from '@/app/RequirePermission';
import { AuthContext } from '@/context/useAuth';
import { PERMISSIONS } from '@/data/permissions';
import { MODULES } from '@/data/modules';
import RoleEditorPage from '@/modules/access/RoleEditorPage';
import type { AuthState, Permission } from '@/types';

const keys = PERMISSIONS.map(p => p.key);
const catalogue = keys.map(key => ({ key, assignable: !key.startsWith('builder.'), full_access_only: key.startsWith('builder.') }));
const role = { id: 7, name: 'Team role', permissions: keys, access_type: 'all', full_access: true, users: 3 };
afterEach(() => vi.unstubAllGlobals());

/**
 * Makes a synthetic signed-in session for the route being rendered.
 * @param permissions - Rights granted by the test server.
 * @returns Authentication context with permission checks.
 */
function actor(permissions: Permission[]): AuthState {
  return {
    isSignedIn: true,
    user: { id: 91, name: 'Test admin', avatar: 'TA', role: { id: 3, name: 'Staff' }, email: '', permissions },
    can: (...requested) => requested.every(key => permissions.includes(key)),
    canAny: (...requested) => requested.some(key => permissions.includes(key)),
    refresh: async () => {}, signOut: async () => {},
  };
}

/**
 * Exercises a direct address without loading a real module or making requests.
 * @param path - Admin route.
 * @param permissions - Permissions in the simulated session.
 * @returns True if the protected child mounted.
 */
function opens(path: string, permissions: Permission[]) {
  const view = render(<AuthContext.Provider value={actor(permissions)}>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route element={<RequirePermission />}><Route path="*" element={<p>Protected screen</p>} /></Route></Routes>
    </MemoryRouter>
  </AuthContext.Provider>);
  const allowed = Boolean(view.queryByText('Protected screen'));
  view.unmount();
  return allowed;
}

it('all registered modules require their own read permission and accept it alone', () => {
  for (const entry of MODULES) {
    expect(opens(entry.path, []), entry.key).toBe(false);
    expect(opens(entry.path, [entry.permission]), entry.key).toBe(true);
    expect(opens(entry.path.toUpperCase(), []), entry.key).toBe(false);
  }
  expect(opens('/profile', [])).toBe(true);
  expect(opens('/roles/7', ['admins.view'])).toBe(true);
  expect(opens('/incident-reports/9', ['incidents.list'])).toBe(false);
  expect(opens('/incident-reports/9', ['incidents.view'])).toBe(true);
});

it.each([
  ['/roles/new', 'admins.view', 'roles.edit'],
  ['/customers/42/edit', 'customers.view', 'customers.edit'],
  ['/dogs/new', 'dogs.view', 'dogs.edit'], ['/dogs/1/edit', 'dogs.view', 'dogs.edit'],
  ['/spaces/new', 'spaces.view', 'spaces.edit'], ['/spaces/1/edit', 'spaces.view', 'spaces.edit'],
  ['/reviews/4/edit', 'reviews.view', 'reviews.edit'],
  ['/marketing/coupons/new', 'discounts.view', 'discounts.edit'],
  ['/marketing/gift-cards/2/edit', 'discounts.view', 'discounts.edit'],
  ['/marketing/media/2/edit', 'media.view', 'media.edit'],
  ['/marketing/space-alerts/new', 'alerts.view', 'alerts.edit'],
  ['/marketing/pages/about/edit', 'pages.view', 'pages.edit'],
] as const)('protects the direct editor at %s', (path, view, edit) => {
  expect(opens(path, [view])).toBe(false);
  expect(opens(path + '/', [edit])).toBe(false);
  expect(opens(path, [view, edit])).toBe(true);
});

it('keeps page authoring separate from publishing and from editing site menus', () => {
  const editorial: Permission[] = ['pages.view', 'builder.view', 'builder.edit'];
  expect(opens('/marketing/pages/new', ['pages.view', 'pages.edit'])).toBe(false);
  expect(opens('/marketing/pages/new', editorial)).toBe(true);
  expect(opens('/marketing/pages/site/header/edit', ['pages.view', 'builder.view', 'builder.publish'])).toBe(false);
  expect(opens('/marketing/pages/site/footer/edit', editorial)).toBe(true);
  expect(opens('/marketing/pages/site/header', ['pages.view'])).toBe(false);
  expect(opens('/marketing/pages/about/edit', editorial)).toBe(true);
});

/**
 * Opens an existing role against a local synthetic catalogue.
 * @param full - Initial full access setting.
 * @param permissions - Access rights of the person editing the role.
 * @returns Captured updates.
 */
function editor(full: boolean, permissions = keys) {
  const updates: { permissions: Permission[] }[] = [];
  const current = full ? role : { ...role, full_access: false, access_type: 'selected', permissions: ['dogs.view'] };
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    const changes = options.body ? JSON.parse(String(options.body)) : {};
    if (options.method === 'PUT') updates.push(changes);
    return Response.json({ success: '1', data: { role: { ...current, ...changes }, catalogue } });
  }));
  const router = createMemoryRouter([{ path: '/roles/:id', element: <RoleEditorPage /> }], { initialEntries: ['/roles/7'] });
  render(<QueryClientProvider client={new QueryClient()}><AuthContext.Provider value={actor(permissions)}>
    <RouterProvider router={router} />
  </AuthContext.Provider></QueryClientProvider>);
  return updates;
}

it('removing full access drops locked permissions before save', async () => {
  const updates = editor(true);
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Full access' }));
  expect(screen.getByRole('checkbox', { name: /See the page builder/ })).not.toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Save role' }));
  await waitFor(() => expect(updates).toHaveLength(1));
  expect(updates[0]?.permissions).toEqual(catalogue.filter(item => item.assignable).map(item => item.key));
});

it('searching a permission and selecting the results preserves other modules', async () => {
  const updates = editor(false);
  const search = await screen.findByRole('searchbox', { name: 'Find a permission' });
  await userEvent.type(search, 'SEE SPACES');
  expect(screen.queryByRole('checkbox', { name: 'See dogs' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Select shown in Spaces' }));
  await userEvent.clear(search);
  expect(screen.getByRole('checkbox', { name: /See dogs/ })).toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Save role' }));
  await waitFor(() => expect(updates[0]?.permissions).toEqual(['spaces.view', 'dogs.view']));
});

it('accepts only one save when the same action fires twice before React renders', async () => {
  const updates = editor(false);
  const button = await screen.findByRole('button', { name: 'Save role' });
  await userEvent.click(screen.getByRole('checkbox', { name: /See spaces/ }));
  await act(async () => { button.click(); button.click(); });
  expect(updates).toHaveLength(1);
});

it('restricted managers see broader roles in view-only mode', async () => {
  editor(true, ['admins.view', 'roles.edit']);
  expect(await screen.findByLabelText(/Role name/)).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save role' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete role' })).toBeNull();
});
