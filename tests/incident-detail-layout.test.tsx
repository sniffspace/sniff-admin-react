import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import IncidentReportPage from '@/modules/incidents/IncidentReportPage';
import { incidents } from '@/modules/incidents/api';
import type * as IncidentApi from '@/modules/incidents/api';

const access = vi.hoisted(() => ({ revealed: true, edit: true }));
vi.mock('@/modules/identity', () => ({ useIdentityAccess: () => access, IdentityAccessBar: () => <div>Access to real customer details</div> }));
vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: (permission: string) => permission === 'incidents.edit' ? access.edit : true }) }));
vi.mock('@/modules/incidents/api', async original => ({
  ...await original<typeof IncidentApi>(),
  incidents: { detail: vi.fn(), status: vi.fn(), file: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
  access.revealed = true;
  access.edit = true;
  vi.mocked(incidents.detail).mockResolvedValue({
    report: { id: 7, reference: 'GIR-7', booking_id: 21, booking_number: 'B21', space_id: 3, space_name: 'Lake Park', status: 'new', incident_date: '2026-11-01', created_date: null, user_id: 12, guest_full_name: 'Example Guest' },
    revealed: true, answers: [{ id: 12, section_title: 'Incident information', field_label: 'What happened?', item_number: 2, answer_text: 'First line\nSecond line' }],
    files: [{ id: 55, original_name: 'report.pdf', size_bytes: 1536, field_key: 'document' }], events: [{ id: 9, action: 'VIEW', createdAt: '2026-11-02T04:00:00Z' }],
  });
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/incident-reports/7']}>
    <Routes><Route path="/incident-reports/:id" element={<IncidentReportPage />} /></Routes>
  </MemoryRouter></QueryClientProvider>);
}

it('groups the original questions and files and saves a review status against the previous value', async () => {
  mount();
  await screen.findByRole('heading', { name: 'Submitted answers' });
  expect(screen.getByRole('heading', { name: 'Incident information' })).toBeInTheDocument();
  expect(screen.getByText('First line Second line')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'B21' })).toHaveAttribute('href', '/bookings/21');
  expect(screen.getByRole('button', { name: 'Download report.pdf' })).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Report history' })).getByText('Report viewed')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Review status' }), 'reviewed');
  await userEvent.click(screen.getByRole('button', { name: 'Save status' }));
  expect(incidents.status).toHaveBeenCalledWith(7, 'reviewed', 'new');
});

it('hides private answers, filenames and guest details and respects read-only permissions', async () => {
  access.revealed = false;
  access.edit = false;
  mount();
  await screen.findByRole('heading', { name: 'GIR-7' });
  expect(screen.getByRole('heading', { name: 'Report details' })).toBeInTheDocument();
  expect(screen.queryByText('Example Guest')).not.toBeInTheDocument();
  expect(screen.queryByText('What happened?')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Save status' })).not.toBeInTheDocument();
});
