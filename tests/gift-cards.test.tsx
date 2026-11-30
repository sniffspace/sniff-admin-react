import { describe, expect, it } from 'vitest';
import { giftCardStatus } from '../src/modules/gift-cards/api';

describe('gift card balances', () => {
  it('marks expired cards before checking an unused balance', () => {
    expect(giftCardStatus({ price_cents: 5000, used_cents: 0, remaining_cents: 5000, expire_date: '2026-10-25', scheduled_date: null }, '2026-10-26')).toBe('Expired');
  });
  it('shows a scheduled card before it can be sent', () => {
    expect(giftCardStatus({ price_cents: 5000, used_cents: 0, remaining_cents: 5000, expire_date: '2027-10-26', scheduled_date: '2026-10-27' }, '2026-10-26')).toBe('Scheduled');
  });
});
