import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { expect, it, vi } from 'vitest';
import ActivityMap from '@/modules/dashboard/ActivityMap';
import { dashboardApi } from '@/modules/dashboard/api';

vi.mock('@/modules/identity', () => ({ useIdentityAccess: () => ({ revealed: false, loading: false }), IdentityAccessBar: () => null }));
vi.mock('@/modules/dashboard/GoogleActivityMap', () => ({ GoogleActivityMap: () => null }));

/** Displays the current reporting URL so the legacy-link behaviour can be verified. */
function ReportingUrl() {
  return <output aria-label="Reporting URL">{useLocation().search}</output>;
}

it.each(['bookings', 'dogs', 'spaces'])('opens saved %s map links as a single space map and keeps the reporting filters', async layer => {
  const read = vi.spyOn(dashboardApi, 'records').mockResolvedValue({ layers: [{ key: 'spaces', label: 'Spaces' }], layer: 'spaces',
    pins: [], rows: [], coverage: '0 of 0 spaces mapped', empty_message: 'No spaces in Victoria.' });
  try {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<MemoryRouter initialEntries={['/?period=last_month&state=VIC&map_layer=' + layer]}><QueryClientProvider client={client}>
      <ReportingUrl /><ActivityMap filters={{ period: 'last_month', state: 'VIC' }} />
    </QueryClientProvider></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Space locations' })).toBeVisible();
    expect(await screen.findByText('0 of 0 spaces mapped')).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Map layers' })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText('Reporting URL')).toHaveTextContent(/^\?period=last_month&state=VIC$/));
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[0]).toEqual({ state: 'VIC', page: 1, per_page: 10 });
  } finally { read.mockRestore(); }
});
