// Owner, 26 Nov 2026: "Refund ($) only allowed money not text". A money box keeps digits and one
// point with at most 2 decimals while the admin types or pastes - letters, symbols, a minus sign
// and a third decimal never get in (memory: a money box, Joi and the column must agree).
import { describe, expect, it } from 'vitest';
import { moneyTyping } from '@/lib/format';

describe('moneyTyping', () => {
  it('keeps a real amount as typed', () => {
    for (const v of ['', '0', '25', '25.', '25.5', '25.50', '123456.78']) expect(moneyTyping(v), v).toBe(v);
  });
  it('drops text, symbols and a minus sign', () => {
    expect(moneyTyping('abc')).toBe('');
    expect(moneyTyping('12a.5b')).toBe('12.5');
    expect(moneyTyping('$25.00')).toBe('25.00');
    expect(moneyTyping('-5')).toBe('5');
    expect(moneyTyping('1,250.00')).toBe('1250.00');
    expect(moneyTyping('20 dollars')).toBe('20');
  });
  it('one point and two decimals at most; a leading point becomes 0.', () => {
    expect(moneyTyping('1.2.3')).toBe('1.23');
    expect(moneyTyping('9.999')).toBe('9.99');
    expect(moneyTyping('.5')).toBe('0.5');
  });
  it('no more than six whole dollars, as the amount check allows', () => {
    expect(moneyTyping('12345678')).toBe('123456');
    expect(moneyTyping('1234567.89')).toBe('123456.89');
  });
});
