import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import IncidentReportPage from '@/modules/incidents/IncidentReportPage';
import { incidents } from '@/modules/incidents/api';

vi.mock('@/modules/identity', () => ({
  useIdentityAccess: () => ({ revealed: false, loading: false }),
  IdentityAccessBar: () => null,
}));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => false }) }));

it('keeps the local submission time for incident triage and a single clock for administrative history', async () => {
  const detail = vi.spyOn(incidents, 'detail').mockResolvedValue({
    report: {
      id: 7, reference: 'GIR-7', status: 'new', space_id: 5, space_name: 'Perth yard', user_id: null,
      booking_number: '1009', booking_id: null, incident_date: '2026-01-15', created_date: '2026-01-15T00:15:00Z',
      created_space_time: '14/01/2026, 9:15 pm AWST',
    },
    events: [{ id: 8, action: 'VIEW', createdAt: '2026-01-15T05:30:00Z', created_space_time: '15/01/2026, 1:30 pm AWST' }],
    answers: [], files: [], revealed: false,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/incident-reports/7']}>
    <Routes><Route path="/incident-reports/:id" element={<IncidentReportPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>);

  await screen.findByRole('heading', { name: 'GIR-7' });
  const submitted = screen.getByText('Submitted').nextElementSibling;
  expect(submitted).toHaveTextContent('15/01/2026, 12:15 am');
  expect(submitted).toHaveTextContent('Space time 14/01/2026, 9:15 pm AWST');
  expect(screen.getByText('Incident date').nextElementSibling?.textContent).toBe('15/01/2026');
  const history = within(screen.getByRole('list', { name: 'Report history' }));
  expect(history.getByText('15/01/2026, 4:30 pm')).toBeVisible();
  expect(history.queryByText('15/01/2026, 1:30 pm AWST')).not.toBeInTheDocument();
  expect(detail).toHaveBeenCalledTimes(1);
  detail.mockRestore();
});
