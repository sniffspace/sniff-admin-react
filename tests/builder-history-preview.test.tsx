import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { AppPage } from '@/modules/app-pages/api';
import { RevisionHistory } from '@/modules/builder/RevisionHistory';
import { VersionHistory } from '@/modules/builder/VersionHistory';
import { builderApi, type BuilderEntry } from '@/modules/builder/api';
import { http } from '@/lib/http';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('opens a chosen version from its row, compares its changes offline and never saves or restores', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network disabled')));
  const entry: BuilderEntry = { address:'/parks', exists: true, content_type: 'blocks', name: 'Parks', live_version: 4, draft: null,
    scheduled: [], draft_token: 'none', serve_from_builder: true };
  const versions = [4, 3, 1].map(version => ({ version, state: 'published', is_live: version === 4, published_date: '2026-12-12 16:00:00' }));
  vi.spyOn(builderApi, 'history').mockResolvedValue({ rows: versions, total: 3 } as Awaited<ReturnType<typeof builderApi.history>>);
  const restore = vi.spyOn(builderApi, 'restore');
  const get = vi.spyOn(http, 'get').mockImplementation(async url => {
    if (url.endsWith('/versions')) return { rows: versions, total: 3 };
    const version = Number(url.split('/').at(-1));
    return { content: { sections: [{ type: 'section', id: 'intro', v: 1, blocks: [
      { type:'heading', id:'title', v:1, props:{ text:version === 3 ? 'Quiet gardens' : 'Garden walks' } },
    ] }] } };
  });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: {queries: {retry:false}} })}>
    <VersionHistory kind="page" pageKey="parks" entry={entry} canEdit={false} />
  </QueryClientProvider></MemoryRouter>);
  await screen.findByText('Version 3', {}, {timeout:10000});
  expect(get).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', {name:'Preview version 3'}));
  const dialog = within(await screen.findByRole('dialog', {name:'Preview version 3'}));
  expect(await dialog.findByText('Quiet gardens')).toBeVisible();
  expect(dialog.queryByText('Garden walks')).toBeNull();
  expect(get.mock.calls.filter(([url]) => url.endsWith('/3'))).toHaveLength(1);
  await user.click(dialog.getByRole('button', {name:'Show changes'}));
  expect(await dialog.findByText('Garden walks')).toBeVisible();
  expect(dialog.getByLabelText('Before')).toHaveDisplayValue('Version 1');
  expect(dialog.getByLabelText('After')).toHaveDisplayValue('Version 3');
  expect(dialog.getByText(/1 changed part/)).toBeVisible();
  expect(restore).not.toHaveBeenCalled();
});

it('compares a shared header change even if none of its sections changed', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network disabled')));
  const versions = [3, 2].map(version => ({ version, state:'published' }));
  vi.spyOn(http, 'get').mockImplementation(async url => url.endsWith('/versions')
    ? { rows:versions, total:2 }
    : { content:{ sections:[], phone_menus:url.endsWith('/3') } });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>
    <RevisionHistory kind="shared_part" pageKey="site_header" name="Header" sharedPart="header" />
  </QueryClientProvider></MemoryRouter>);
  await userEvent.click(screen.getByRole('button', {name:'Compare versions'}));
  expect(await screen.findByText('Changed phone menu')).toBeVisible();
  expect(screen.queryByText('These versions are the same.')).toBeNull();
});

it('compares the original with the last published app version using only page read access', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network disabled')));
  const native = {
    key:'about', name:'About', path:'/about', group:'Content pages', draft_token:'none', status:'original',
    live:null, draft:null, page_fields:[], changes:[], history:[{ version:7, state:'published', edit_count:1,
      published_by_name:'Admin', published_date:null, note:'' }],
    sections:[{ id:'banner', label:'Top banner', description:'', type:'hero', heading:'About', locked:false,
      fields:[], switch:{path:'sections/banner/enabled', start:true, current:true, value:true, edited:false} }],
    placeholders:[], picture_base:'', uploads_ready:true, table_ready:true,
  } as AppPage;
  const get = vi.spyOn(http, 'get').mockResolvedValue({ content:[{ path:'sections/banner/enabled', value:false }] });
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>
    <RevisionHistory native={native} name={native.name} pageKey={native.key} focusVersion={0} />
  </QueryClientProvider></MemoryRouter>);
  const dialog = within(screen.getByRole('dialog'));
  expect(get).not.toHaveBeenCalled();
  await userEvent.click(dialog.getByRole('button', {name:'Compare versions'}));
  expect(dialog.getByLabelText('Before')).toHaveDisplayValue('Original');
  expect(dialog.getByLabelText('After')).toHaveDisplayValue('Version 7');
  expect(await dialog.findByText('Changed Top banner')).toBeVisible();
  expect(get.mock.calls.map(([url]) => url)).toEqual(['/pages/about/versions/7']);
});
