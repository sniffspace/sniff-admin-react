import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '@/context/useAuth';
import SiteConfigPage from '@/modules/site-config/SiteConfigPage';
import { validateSetting } from '@/modules/site-config/api';
import type { AuthState, Permission } from '@/types';

const site = { key: 'site_name', label: 'Site name', kind: 'text', group: 'Site and contact', help: 'The name shown to visitors.',
  value: 'Example', revision: 'a'.repeat(64), required: true, max_length: 100 };
const social = { ...site, key: 'ticktok', label: 'TikTok', value: 'https://tiktok.com/@example', group: 'Social links',
  help: 'Public profile link.', kind: 'url', domains: ['tiktok.com'], required: false, max_length: 1000 };
afterEach(() => vi.unstubAllGlobals());

/**
 * Renders Config with two public settings and a synthetic session.
 * @param access - Session permissions for this case.
 * @param mode - Optional service response for negative cases.
 * @returns The reads and writes submitted by the real page.
 */
function openConfig(access: Permission[], mode: 'ok' | 'stale' | 'failed' | 'empty' = 'ok') {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const actor: AuthState = {
    user: { id: 17, role: { id: 4, name: 'Team' }, name: 'Manager', avatar: 'M', email: '', permissions: access },
    isSignedIn: true, can: (...keys) => keys.every(key => access.includes(key)), canAny: (...keys) => keys.some(key => access.includes(key)),
    refresh: async () => {}, signOut: async () => {},
  };
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, options: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const path = url.pathname.replace(/^\/api/, '') + url.search;
    const body = options.body ? JSON.parse(String(options.body)) : undefined;
    calls.push({ path, method: options.method ?? 'GET', body });
    if (mode === 'failed') return Response.json({ success: '0', type: 'unavailable', message: 'Settings unavailable.' }, { status: 503 });
    if (mode === 'stale' && body) return Response.json({ success: '0', type: 'conflict', message: 'Someone else changed this setting.' }, { status: 409 });
    const current = mode === 'stale' && calls.length > 1 ? { ...site, value: 'Latest site' } : site;
    const all = mode === 'empty' ? [] : [current, social];
    const rows = url.searchParams.has('category') ? (url.searchParams.has('search') ? [] : [social])
      : url.searchParams.has('search') ? [current] : all;
    const data = body ? { setting: { ...site, value: body.value, revision: 'b'.repeat(64) } }
      : { rows, groups: [site.group, social.group], total: rows.length, available: all.length };
    return Response.json({ success: '1', type: 'ok', message: 'Done', data });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthContext.Provider value={actor}>
    <MemoryRouter><SiteConfigPage /></MemoryRouter>
  </AuthContext.Provider></QueryClientProvider>);
  return calls;
}

const edit: Permission[] = ['settings.view', 'settings.edit'];

it('does not load settings or shortcuts without the view permission', async () => {
  const calls = openConfig(['settings.edit', 'admins.view', 'pages.view']);
  expect(await screen.findByText('You do not have access to this screen')).toBeVisible();
  expect(screen.queryByRole('navigation', { name: 'Related settings' })).toBeNull();
  expect(calls).toHaveLength(0);
});

it('read-only staff can filter the safe settings by category and help without edit actions', async () => {
  const calls = openConfig(['settings.view']);
  expect(await screen.findByText('Example')).toBeVisible();
  expect(screen.getByText('The name shown to visitors.').closest('li')).toHaveAttribute('data-cue-clear');
  expect(screen.getByText('View only')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Social links' } });
  expect(await screen.findByText('1 of 2 settings')).toBeVisible();
  expect(screen.queryByText('Example')).toBeNull();
  const search = screen.getByRole('searchbox', { name: 'Search settings' });
  fireEvent.change(search, { target: { value: '  visitors  ' } });
  expect(await screen.findByText('No matching settings')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: '' } });
  expect(await screen.findByText('Example')).toBeVisible();
  expect(screen.queryByText('TikTok')).toBeNull();
  expect(calls.map(call => call.path)).toEqual([
    '/site-config', '/site-config?category=Social+links',
    '/site-config?search=visitors&category=Social+links', '/site-config?search=visitors',
  ]);
});

it('validates locally, prevents duplicate submissions and updates only the saved setting', async () => {
  const calls = openConfig(edit);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Site name' }));
  const dialog = within(screen.getByRole('dialog'));
  const input = dialog.getByLabelText(/Site name/);
  expect(input).toHaveAttribute('maxlength', '100');
  const save = dialog.getByRole('button', { name: 'Save changes' });
  expect(save).toBeEnabled();
  fireEvent.change(input, { target: { value: ' ' } });
  fireEvent.click(save);
  expect(dialog.getByRole('alert')).toBeVisible();
  fireEvent.change(input, { target: { value: '<script>' } });
  fireEvent.click(save);
  expect(dialog.getByRole('alert')).toBeVisible();
  expect(calls).toHaveLength(1);
  fireEvent.change(input, { target: { value: '  New name  ' } });
  expect(dialog.getByText('Unsaved change')).toBeVisible();
  await act(async () => { save.click(); save.click(); });
  expect(await screen.findByText('New name')).toBeVisible();
  expect(screen.getByText(social.value)).toBeVisible();
  expect(calls.slice(1)).toEqual([{ method: 'PUT', path: '/site-config/site_name', body: { value: 'New name', revision: site.revision } }]);
});

it('keeps a conflicting draft until the operator explicitly loads the current value', async () => {
  openConfig(edit, 'stale');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Site name' }));
  const dialog = within(screen.getByRole('dialog'));
  const input = dialog.getByLabelText(/Site name/);
  fireEvent.change(input, { target: { value: 'Local draft' } });
  await act(async () => { dialog.getByRole('button', { name: 'Save changes' }).click(); });
  expect(input).toHaveValue('Local draft');
  expect(dialog.getByRole('alert')).toHaveTextContent('Someone else changed this setting.');
  await act(async () => { dialog.getByRole('button', { name: 'Load current value' }).click(); });
  expect(input).toHaveValue('Latest site');
});

it('refuses the wrong social host without sending any changes', async () => {
  const calls = openConfig(edit);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit TikTok' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('TikTok'), { target: { value: 'https://tiktok.com.example.test/' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  expect(dialog.getByRole('alert')).toBeVisible();
  expect(calls).toHaveLength(1);
});

it('shows a retry when the service cannot be reached', async () => {
  openConfig(edit, 'failed');
  expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
});

it('distinguishes missing configuration rows from a search with no matches', async () => {
  openConfig(edit, 'empty');
  expect(await screen.findByText('No settings available')).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Edit/ })).toBeNull();
});

it('shows related settings only when the signed-in administrator can open them', async () => {
  openConfig([...edit, 'admins.view', 'pages.view', 'builder.view']);
  await screen.findByText('Example');
  expect(screen.getByRole('link', { name: /Roles and permissions/ })).toHaveAttribute('href', '/roles');
  expect(screen.getByRole('link', { name: 'Site header' })).toHaveAttribute('href', '/marketing/pages/site/header');
  expect(screen.getByRole('link', { name: 'Site footer' })).toHaveAttribute('href', '/marketing/pages/site/footer');
});

it('keeps shortcuts to restricted configuration pages out of the screen', async () => {
  openConfig(['settings.view', 'pages.view']);
  await screen.findByText('Example');
  expect(screen.queryByRole('link', { name: /Roles and permissions|Site header|Site footer/ })).toBeNull();
});

it('respects dynamic listing bounds and allows line breaks only for multiline settings', () => {
  const maximum = { ...site, kind: 'integer' as const, min: 6, max: 20, max_length: 2 };
  expect(validateSetting(maximum, '5')).not.toBe('');
  expect(validateSetting(maximum, '6')).toBe('');
  expect(validateSetting(maximum, '20')).toBe('');
  expect(validateSetting(maximum, '21')).not.toBe('');
  expect(validateSetting({ ...site, kind: 'textarea' }, 'Address\nSuburb')).toBe('');
  expect(validateSetting({ ...site, kind: 'text' }, 'Address\nSuburb')).not.toBe('');
});
