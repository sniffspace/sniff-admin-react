import { describe, expect, it } from 'vitest';
import { formatLedgerDescription } from '@/lib/format';

describe('ledger descriptions shown in the admin', () => {
  it('removes the generated row number and keeps the explanation', () => {
    expect(formatLedgerDescription('Debit of credit #1293. Guest requested a correction')).toBe('Debit of credit. Guest requested a correction');
    expect(formatLedgerDescription('Reversal of transaction #99. Duplicate posting')).toBe('Reversal of transaction. Duplicate posting');
  });

  it('preserves genuine booking, invoice and payment references', () => {
    expect(formatLedgerDescription('Booking #50047062, invoice #1293')).toBe('Booking #50047062, invoice #1293');
    expect(formatLedgerDescription('Payment reference pi_123')).toBe('Payment reference pi_123');
  });
});
