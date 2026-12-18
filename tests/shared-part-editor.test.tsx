import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { MenuFields, NoticeFields, SocialFields } from '@/modules/builder/MenuFields';
import SharedPartPage from '@/modules/builder/SharedPartPage';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';
import type { MenuGroup, SiteNotice, SiteSocial } from '@/modules/builder/layers';

const rights = vi.hoisted(() => new Set(['builder.view', 'builder.edit', 'builder.publish']));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (key: string) => rights.has(key) }) }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  rights.add('builder.edit');
  rights.add('builder.publish');
});

const header: MenuGroup[] = [
  { slot: 'primary', title: 'Main menu', links: [
    { label: 'Learn', target: '/learn', page: 'learn', children: [{ label: 'Guides', target: '/guides', audience: 'signed_in' }] },
    { label: 'Visit', target: '/visit', enabled: false },
  ] },
  { slot: 'mobile.0', title: 'Account', links: [{ label: 'Sign in', target: '/login', audience: 'signed_out' }] },
];

/**
 * Keeps the draft under test in the same controlled state as the builder.
 * @param props - An initial set of header or footer menus.
 * @returns The menu editor and its current draft.
 */
function Harness({ initial = header }: { initial?: MenuGroup[] }) {
  const [groups, change] = useState(initial);
  return <>
    <MenuFields part={initial === header ? 'header' : 'footer'} groups={groups} change={change} />
    <output aria-label="Draft">{JSON.stringify(groups)}</output>
  </>;
}

/**
 * Reads the controlled draft without relying on internal component state.
 * @returns The current menu slots and links.
 */
function draft(): MenuGroup[] {
  return JSON.parse(screen.getByLabelText('Draft').textContent || '[]');
}

test('one selected menu and link stay identifiable when editing the audience and moving a submenu', async () => {
  const user = userEvent.setup();
  render(<Harness />);
  expect(screen.getByLabelText('Menu group')).toHaveValue('primary');
  await user.click(screen.getByRole('button', { name: 'Edit Learn Everyone' }));
  expect(screen.getByRole('button', { name: 'Edit Learn Everyone' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByLabelText('Link label')).toHaveValue('Learn');
  await user.selectOptions(screen.getByLabelText('Show to'), 'signed_in');
  expect(draft()[0]?.links[0]).toMatchObject({ page: 'learn', audience: 'signed_in' });
  await user.click(screen.getByRole('button', { name: 'Move link down' }));
  expect(draft()[0]?.links[1]?.children?.[0]?.target).toBe('/guides');
  expect(screen.getByLabelText('Link label')).toHaveValue('Learn');
  await user.click(screen.getByRole('button', { name: 'Edit Guides Signed-in members' }));
  expect(screen.getByLabelText('Show to')).toHaveValue('signed_in');
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: '/training' } });
  expect(draft()[0]?.links[1]?.children?.[0]?.target).toBe('/training');
  expect(draft()[0]?.links[1]?.page).toBe('learn');
  await user.selectOptions(screen.getByLabelText('Menu group'), 'mobile.0');
  await user.click(screen.getByRole('button', { name: 'Edit Sign in Signed-out visitors' }));
  expect(screen.getByLabelText('Show to')).toHaveValue('signed_out');
});

test('a new submenu becomes the editing target and accidental removals can be cancelled', async () => {
  const user = userEvent.setup();
  render(<Harness />);
  await user.click(screen.getByRole('button', { name: 'Edit Learn Everyone' }));
  await user.click(screen.getByRole('button', { name: 'Add submenu link' }));
  expect(screen.getByLabelText('Link label')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('Link label'), { target: { value: 'Local parks' } });
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'javascript:bad()' } });
  expect(screen.getByLabelText('Destination')).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: '/parks' } });
  await user.click(screen.getByLabelText('Show link'));
  expect(draft()[0]?.links[0]?.children?.[1]).toMatchObject({ target: '/parks', enabled: false });
  await user.click(screen.getByRole('button', { name: 'Remove link' }));
  await user.keyboard('{Escape}');
  expect(draft()[0]?.links[0]?.children).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Remove link' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove link' }));
  expect(draft()[0]?.links[0]?.children).toHaveLength(1);
});

test('new groups use the numbered visitor slots, with fixed legal links kept intact', async () => {
  const user = userEvent.setup();
  render(<Harness initial={[
    { slot: 'column.0', title: 'Explore', links: [] },
    { slot: 'legal', title: 'Legal links', links: [{ label: 'Terms', page: 'terms', target: '/terms' }] },
  ]} />);
  await user.click(screen.getByRole('button', { name: 'Add footer menu group' }));
  expect(screen.getByLabelText('Menu group')).toHaveValue('column.1');
  expect(draft().map(group => group.slot)).toEqual(['column.0', 'column.1', 'legal']);
  fireEvent.change(screen.getByLabelText('Menu heading'), { target: { value: 'Company' } });
  await user.click(screen.getByRole('button', { name: 'Move group up' }));
  expect(screen.getByLabelText('Menu group')).toHaveValue('column.0');
  expect(draft().find(g => g.slot === 'column.0')?.title).toBe('Company');
  expect(draft().find(g => g.slot === 'column.1')?.title).toBe('Explore');
  await user.click(screen.getByRole('button', { name: 'Remove group' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove group' }));
  expect(draft().some(g => g.title === 'Company')).toBe(false);
  await user.selectOptions(screen.getByLabelText('Menu group'), 'legal');
  expect(screen.queryByRole('button', { name: 'Remove group' })).toBeNull();
  expect(draft().find(g => g.slot === 'legal')?.links[0]?.page).toBe('terms');
});

test('site and social overrides explain missing phrases and unsafe addresses', async () => {
  const onChange = vi.fn();
  const notice: SiteNotice = { enabled: true, text: 'Read more', link_text: 'Help', url: '/help' };
  const social: SiteSocial = { facebook: '', instagram: 'http://example.test/instagram' };
  render(<><NoticeFields notice={notice} onChange={onChange} /><SocialFields social={social} onChange={onChange} /></>);
  expect(screen.getByLabelText('Words to link')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Instagram address')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('Facebook address')).not.toHaveAttribute('aria-invalid', 'true');
  fireEvent.click(screen.getByLabelText('Customise Instagram link'));
  expect(onChange).toHaveBeenCalledWith({ facebook: '' });
});

const record: BuilderEntry = {
  exists: true, content_type: 'blocks', name: 'Header', address: '',
  live_version: 2, draft: { version: 3, hash: 'draft' }, draft_token: '3.1',
  scheduled: [], serve_from_builder: true,
};

/**
 * Opens a real shared part route with test-only data and blocked network calls.
 * @param path - The site part and optional edit suffix.
 * @param entry - What the server holds for it.
 * @returns The test user's keyboard and pointer.
 */
function open(path = 'header', entry: BuilderEntry = record) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network disabled')));
  vi.spyOn(builderApi, 'shared').mockResolvedValue(entry);
  vi.spyOn(builderApi, 'catalogue').mockResolvedValue({});
  vi.spyOn(builderApi, 'sharedVersion').mockImplementation(async (_, version) => ({
    hash: version === 3 ? 'draft' : 'live',
    content: { sections: [], navigation: version === 3 ? header : [{ slot: 'primary', title: 'Live', links: [{ label: 'Live link', target: '/live' }] }],
      notice: { text: '', link_text: '', enabled: false, url: '' } },
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([
    { path: '/marketing/pages/site/:part', element: <SharedPartPage /> },
    { path: '/marketing/pages/site/:part/edit', element: <SharedPartPage /> },
  ], { initialEntries: ['/marketing/pages/site/' + path] });
  render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
  return userEvent.setup();
}

test('the selected design and audience control preview while publication requires confirmation', async () => {
  const publish = vi.spyOn(builderApi, 'publishShared').mockResolvedValue({ version: 3 });
  const user = open();
  expect(await screen.findByRole('button', { name: 'Draft' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Published' })).toBeVisible();
  expect(await screen.findByText('Learn')).toBeVisible();
  expect(screen.queryByText('Guides')).toBeNull();
  await user.selectOptions(screen.getByLabelText('Preview as'), 'member');
  expect(screen.getByText('Guides')).toBeVisible();
  expect(screen.queryByText('Visit')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Published' }));
  expect(await screen.findByText('Live link')).toBeVisible();
  // Publishing is asked with the draft on the screen, never beside the design it would replace.
  await user.click(screen.getByRole('button', { name: 'Publish header' }));
  expect(screen.getByText('Guides')).toBeVisible();
  expect(screen.queryByText('Live link')).toBeNull();
  expect(publish).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish header' }));
  await waitFor(() => expect(publish).toHaveBeenCalledWith('site_header', '3.1'));
});

test('view-only access keeps drafts inspectable without edit, save or publish controls', async () => {
  rights.delete('builder.edit');
  rights.delete('builder.publish');
  open('header/edit');
  expect(await screen.findByText('Learn')).toBeVisible();
  expect(builderApi.catalogue).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Publish header' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Edit header' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
});

test('menu limits prevent a sixty-first sibling and a sixth submenu level', () => {
  let last = { label: 'Deepest', target: '/last' } as MenuGroup['links'][number];
  for (let i = 0; i < 5; i++) last = { label: 'Level ' + i, target: '/level', children: [last] };
  const links = [last, ...Array.from({ length: 59 }, (_, i) => ({ label: 'Item ' + i, target: '/item' }))];
  render(<Harness initial={[{ slot: 'column.0', title: 'Full', links }]} />);
  expect(screen.getByRole('button', { name: 'Add link' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit Deepest Everyone' }));
  expect(screen.queryByRole('button', { name: 'Add submenu link' })).toBeNull();
  expect(screen.getByLabelText('Destination')).toHaveAttribute('maxlength', '2048');
  expect(screen.getByLabelText('Link label')).toHaveAttribute('maxlength', '150');
  expect(screen.getByLabelText('Menu heading')).toHaveAttribute('maxlength', '100');
});

test('a failed publish preserves the draft, revision choices and recovery controls', async () => {
  const publish = vi.spyOn(builderApi, 'publishShared').mockRejectedValue(new Error('The draft has changed.'));
  const user = open();
  await user.click(await screen.findByRole('button', { name: 'Publish header' }));
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Publish header' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The draft has changed.');
  expect(screen.getByRole('button', { name: 'Publish header' })).toBeEnabled();
  expect(screen.getByRole('link', { name: 'Edit header' })).toBeVisible();
  expect(screen.getByText('Learn')).toBeVisible();
  expect(publish).toHaveBeenCalledTimes(1);
});

test('the editor names the same state as the view page: published, or the original design', async () => {
  open('header/edit', { ...record, draft: null, draft_token: 'none' });
  expect(await screen.findByText('Published')).toBeVisible();
  expect(screen.queryByText('Original layout')).toBeNull();
});

test('a header that was never published is the original design in the editor too', async () => {
  // Nothing saved yet: the editor starts from the menus the site is built with.
  vi.spyOn(builderApi, 'menus').mockResolvedValue({ site_header: header, site_footer: [], notice: { text: '', link_text: '', enabled: false, url: '' } });
  open('header/edit', { ...record, live_version: 0, draft: null, draft_token: 'none' });
  expect(await screen.findByText('Original design')).toBeVisible();
});
