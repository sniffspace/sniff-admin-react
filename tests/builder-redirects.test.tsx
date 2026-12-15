import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../src/context/AuthContext';
import RedirectsPage from '../src/modules/builder/RedirectsPage';
import { redirectsApi, type Redirect } from '../src/modules/builder/redirects';
import { ApiError } from '../src/lib/http';

const rows: Redirect[] = [
  { id: 1, from_path: '/Old_Page.php', to: { type: 'page', key: 'park', name: 'Quiet park', address: '/walks/park' }, status_code: 301, created_date: '2026-12-10 09:00:00', in_bin: false },
  { id: 2, from_path: '/summer', to: { type: 'address', address: 'https://example.com/deal' }, status_code: 302, created_date: '2026-12-11 09:00:00', in_bin: false },
  { id: 3, from_path: '/gone', to: { type: 'page', key: null, name: null, address: null, missing: true }, status_code: 301, created_date: '2026-12-12 09:00:00', in_bin: true },
];

/** Opens the list as an admin with the given permissions. */
function open(permissions = ['builder.view', 'builder.publish']) {
  localStorage.setItem('sniff-admin-token', 'fixture');
  localStorage.setItem('sniff-admin-user', JSON.stringify({ id: 7, name: 'Editor', role: { id: 1, name: 'Admin' }, permissions }));
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><AuthProvider><RedirectsPage /></AuthProvider></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(redirectsApi, 'list').mockResolvedValue({ rows, total: 3, page: 1, per_page: 25, total_pages: 1 });
  vi.spyOn(redirectsApi, 'pages').mockResolvedValue([{ key: 'park', name: 'Quiet park', slug: 'walks/park' }]);
  vi.spyOn(redirectsApi, 'save').mockResolvedValue(rows[0]!);
  vi.spyOn(redirectsApi, 'move').mockResolvedValue(rows[0]!);
});
afterEach(() => vi.restoreAllMocks());

it('shows where each old address goes, even when its page no longer exists', async () => {
  open();
  expect(await screen.findByText('/Old_Page.php')).toBeInTheDocument();
  expect(screen.getByText('https://example.com/deal')).toBeInTheDocument();
  expect(screen.getByText('This page no longer exists')).toBeInTheDocument();
});

it('adds a redirect to a page and checks both addresses before sending', async () => {
  const user = userEvent.setup();
  open();
  await user.click(await screen.findByRole('button', { name: 'Add redirect' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Save redirect' }));
  expect(within(dialog).getAllByRole('alert')).toHaveLength(2);
  expect(redirectsApi.save).not.toHaveBeenCalled();
  await user.type(within(dialog).getByRole('textbox', { name: /Old address/ }), ' /Old_Page.php ');
  await user.selectOptions(await within(dialog).findByRole('combobox', { name: /Page/ }), 'park');
  await user.click(within(dialog).getByRole('button', { name: 'Save redirect' }));
  await waitFor(() => expect(redirectsApi.save).toHaveBeenCalledWith(undefined, { from_path: '/Old_Page.php', to_page: 'park', status_code: 301 }));
});

it('changes a redirect to another address and keeps the server reason under its field', async () => {
  const user = userEvent.setup();
  vi.mocked(redirectsApi.save).mockRejectedValue(new ApiError('A page uses this address (Park).', 409, 'address_is_page', { data: { field: 'from_path' } }));
  open();
  await screen.findByText('/summer');
  const row = screen.getByText('/summer').closest('tr')!;
  await user.click(within(row).getByRole('button', { name: /Actions/ }));
  await user.click(await screen.findByRole('menuitem', { name: 'Edit redirect' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('textbox', { name: /New address/ })).toHaveValue('https://example.com/deal');
  await user.click(within(dialog).getByRole('button', { name: 'Save redirect' }));
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /Old address/ })).toHaveAccessibleDescription(/A page uses this address/));
  expect(redirectsApi.save).toHaveBeenCalledWith(2, { from_path: '/summer', to_path: 'https://example.com/deal', status_code: 302 });
});

it('lets a viewer read the list and change nothing', async () => {
  open(['builder.view']);
  expect(await screen.findByText('/Old_Page.php')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Add redirect|Actions for/ })).toBeNull();
});
