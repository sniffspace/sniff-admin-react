import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import BookingCalendarPage from '@/modules/bookings/BookingCalendarPage';

vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => null, useIdentityAccess: () => ({ revealed: false, loading: false }) }));
afterEach(() => vi.unstubAllGlobals());

it('uses the list response for the selected date range, colours its rows and resets the filters together', async () => {
  const calls: string[] = [];
  const tabs = (count: number) => [
    { key: '', label: 'All bookings', count }, { key: 'upcoming', label: 'Upcoming bookings', count },
    { key: 'completed', label: 'Completed bookings', count: 0 }, { key: 'cancelled', label: 'Cancelled bookings', count: 0 },
  ];
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const u = new URL(String(input), 'http://localhost'); calls.push(u.pathname + u.search);
    const month = { month: '2026-10', today: '2026-12-04', status_tabs: tabs(9), weeks: [], navigation: {
      title:'October 2026', today_month:'2026-12', previous_month:null, next_month:'2026-11', default_day:'2026-10-01',
    } };
    const records = { total:47, identity_revealed:false, status_tabs:tabs(47), rows:[{
      id:9, code:'OCT9', date:'2026-10-02', from:'09:00 am',to:'10:00 am',space:{id:null,name:'Test space'},
      dogs:1,guest:null,host:null,status:'upcoming',status_label:'Upcoming',
    }], pagination:{page:1,per_page:10,total_pages:5,from:1,to:10,summary:'Showing 1–10 of 47',
      pages:[1,2,3,4,5],per_page_options:[10,25,50,100],previous_page:null,next_page:2,page_label:'Page 1 of 5',compact_label:'1 / 5'} };
    const data = u.pathname.endsWith('/month') ? month : u.pathname.endsWith('/day') ? { ...records, status_counts:[], shown:1 } : records;
    return Response.json({success:'1',type:'fixture',message:'OK',data});
  });
  vi.stubGlobal('fetch', fetch);
  const router=createMemoryRouter([{path:'/bookings/calendar',element:<BookingCalendarPage/>}],{initialEntries:[
    '/bookings/calendar?month=2026-10&per_page=10&date_from=2026-10-01&date_to=2026-11-27&status=upcoming&page=1',
  ]});
  const client = new QueryClient({ defaultOptions:{queries:{retry:false}} });
  render(<QueryClientProvider client={client}><RouterProvider router={router}/></QueryClientProvider>);
  await screen.findByText('Showing 1–10 of 47');
  const choice = screen.getByRole('radio', { name:/Upcoming bookings/,checked:true });
  expect(choice).toHaveTextContent('47');
  expect(choice).toHaveAttribute('data-row-tone','info');
  expect(screen.getByText('#OCT9').closest('li')).toHaveAttribute('data-row-tone','info');
  expect(within(screen.getByRole('note',{name:'What the row colours mean'})).getByText('Upcoming')).toBeInTheDocument();
  expect(calls.filter(x=>x.startsWith('/api/bookings?'))).toHaveLength(1);
  await userEvent.click(screen.getByRole('button',{name:'Reset filters'}));
  const params = new URLSearchParams(router.state.location.search);
  for (const key of ['status','state','date_from','date_to','page','day']) expect(params.has(key)).toBe(false);
  expect(params.get('month')).toBe('2026-10');
  expect(params.get('per_page')).toBe('10');
  expect(screen.getByRole('button',{name:'Reset filters'})).toBeDisabled();
});
