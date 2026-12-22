import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import AppPagesPage from '@/modules/app-pages/AppPagesPage';
import AppPageDetailPage from '@/modules/app-pages/AppPageDetailPage';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permission === 'pages.view' }) }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each(['/marketing/pages', '/marketing/pages/about'])('converts the Sydney publication and draft clocks at %s', async path => {
  const row = { key:'about', id:1, name:'About Us', path:'/about-us', group:'Content pages', status:'draft',
    live: { version:1, published_date:'2026-12-14 01:30:00', published_by_name:'Editor' },
    draft: { version:2, updated_date:'2026-06-04 08:30:00', updated_by_name:'Editor', edit_count:1 },
    sections:[], changes:[], history:[], placeholders:[], uploads_ready:true, table_ready:true };
  const instants: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    let data: unknown = url.pathname.endsWith('/about') ? row :
      { rows:[row], total:1, page:1, per_page:25, total_pages:1, content_ready:true, table_ready:true };
    if (url.pathname.endsWith('/time-conversions')) {
      instants.push(url.searchParams.get('instant')!);
      data = { rows:[{ kind:'utc', code:'UTC', date:'13/12/2026', time:'2:30 pm' }] };
    }
    return new Response(JSON.stringify({ success:'1', message:'', data }), { headers:{ 'content-type':'application/json' } });
  });
  const router = createMemoryRouter([
    {path:'/marketing/pages',element:<AppPagesPage />}, {path:'/marketing/pages/:key',element:<AppPageDetailPage />},
  ], {initialEntries:[path]});
  const user = userEvent.setup();
  /* The card is off by default (owner, 22 Dec 2026); this is how it works when the build switches it on. */
  vi.stubEnv('VITE_TIME_CONVERSION', 'true');
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><RouterProvider router={router}/></QueryClientProvider>);
  await screen.findAllByText('About Us');
  const stamps = Array.from(document.querySelectorAll('time'));
  expect(stamps.map(el=>el.dateTime)).toEqual(['2026-12-13T14:30:00.000Z', '2026-06-03T22:30:00.000Z']);
  expect(instants).toEqual([]);
  await user.hover(stamps[0]!);
  expect(await screen.findByRole('table',{name:'Time conversion'})).toBeInTheDocument();
  expect(instants).toEqual([stamps[0]!.dateTime]);
});
