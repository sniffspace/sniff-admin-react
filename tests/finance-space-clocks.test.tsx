import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import BankingExplorerPage from '@/modules/finance/BankingExplorerPage';
import { financeApi } from '@/modules/finance/api';

afterEach(() => vi.restoreAllMocks());

it('renders the supplied space label next to the original Sydney date for a ledger movement', async () => {
  const label = '02/01/2026, 12:30 am AWST';
  vi.spyOn(financeApi, 'bankingTrace').mockResolvedValue({
    booking: {
      id: 99, code: '50093B', guest_id: 42, host_id: 81, status: '4', payment_method: '2',
      stored_total_cents: 100, discount_cents: 0, service_fee_cents: 0, stored_commission_cents: 0,
      stored_wallet_paid_cents: 100, stored_other_paid_cents: 0, currency: null, source: 'dtm_booking',
    },
    wallet_rows: [{
      id: 53, person_id: 42, type: 'debit', description: 'Booking payment', amount_cents: 100,
      balance_after_cents: 0, paid: null, occurred_at: '2026-01-01T16:30:00.000Z',
      occurred_space_time: label, source: 'dtm_dog_transaction',
    }],
    host_rows: [], provider: { status: 'not_checked' },
    bank: { status: 'unverified', reason: '' }, journal: { status: 'unavailable', reason: '' },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/finance/banking/99']}>
        <Routes><Route path="/finance/banking/:bookingId" element={<BankingExplorerPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByText(label)).toBeInTheDocument();
  expect(screen.getByText(/02\/01\/2026, 3:30 am/i).closest('small')).toHaveTextContent(/02\/01\/2026, 3:30 am \(Sydney time\)/i);
  expect(screen.getAllByText('Space time')).toHaveLength(1);
});
