import { expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { LegacyBookingHistory } from '@/modules/bookings/BookingHistory';
import type { BookingRecord } from '@/modules/bookings/api';

it('keeps the recorded booking status timestamp and the server-formatted space time together', () => {
  const record = {
    timeline: [{ id: 1, status: 'upcoming', label: 'Booked', amount_cents: 0,
      at: '2026-12-02T02:30:00.000Z', space_time: '01/12/2026, 11:30 pm AWST' }],
    reschedules: [],
  } satisfies Pick<BookingRecord, 'timeline' | 'reschedules'>;
  render(<LegacyBookingHistory record={record} />);
  const cell = within(screen.getByRole('table', { name: 'Booking Log' })).getByRole('cell', { name: /02\/12\/2026/ });
  expect(cell).toHaveTextContent(/2:30\s*am/i);
  expect(within(cell).getByText('01/12/2026, 11:30 pm AWST')).toBeInTheDocument();
});
