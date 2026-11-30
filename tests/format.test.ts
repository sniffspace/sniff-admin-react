import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDay, formatMoney, formatNumber, formatRelative, formatTimeLabel, initials, pluralise, toCents, zoneAbbreviation } from '@/lib/format';

describe('format - money in cents', () => {
  it('formats whole cents as Australian dollars', () => {
    expect(formatMoney(1234)).toBe('$12.34');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(100000)).toBe('$1,000.00');
    expect(formatMoney(-550)).toBe('-$5.50');
  });
  it('shows a dash for nothing and for a non-integer (never a wrong number)', () => {
    expect(formatMoney(null)).toBe('—');
    expect(formatMoney(undefined)).toBe('—');
    expect(formatMoney(12.5)).toBe('—');
    expect(formatMoney(Number.NaN)).toBe('—');
  });
  it('toCents parses dollars from a form, blank -> null, junk -> NaN', () => {
    expect(toCents('12.34')).toBe(1234);
    expect(toCents('$1,000.00')).toBe(100000);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents('')).toBeNull();
    expect(toCents(null)).toBeNull();
    expect(toCents('abc')).toBeNaN();
  });
});

describe('format - clocks', () => {
  it('a calendar day is never shifted by a zone', () => {
    expect(formatDay('2026-10-24')).toBe('24/10/2026');
    expect(formatDay('2026-10-24T23:30:00Z')).toBe('24/10/2026');
    expect(formatDay('')).toBe('—');
    expect(formatDay('nonsense')).toBe('—');
  });
  it('an instant is shown in the named zone - Sydney vs Perth differ by two or three hours', () => {
    const instant = '2026-01-15T03:05:00Z';
    expect(formatDateTime(instant, 'Australia/Sydney')).toBe('15/01/2026, 2:05 pm');
    expect(formatDateTime(instant, 'Australia/Perth')).toBe('15/01/2026, 11:05 am');
    expect(formatDateTime(null)).toBe('—');
  });
  it('DST: the same clock time in Sydney is a different instant in July and January', () => {
    expect(formatDateTime('2026-07-15T04:00:00Z', 'Australia/Sydney')).toBe('15/07/2026, 2:00 pm');
    expect(formatDateTime('2026-01-15T04:00:00Z', 'Australia/Sydney')).toBe('15/01/2026, 3:00 pm');
  });
  it('time labels stored by the app read as the app shows them', () => {
    expect(formatTimeLabel('07:00 AM')).toBe('7:00 am');
    expect(formatTimeLabel('7:00 AM')).toBe('7:00 am');
    expect(formatTimeLabel('12:30pm')).toBe('12:30 pm');
    expect(formatTimeLabel('')).toBe('—');
  });
  it('relative time reads naturally', () => {
    const now = new Date('2026-10-24T10:00:00Z');
    expect(formatRelative('2026-10-24T09:59:30Z', now)).toBe('30 seconds ago');
    expect(formatRelative('2026-10-24T09:00:00Z', now)).toBe('1 hour ago');
    expect(formatRelative('2026-10-22T10:00:00Z', now)).toBe('2 days ago');
  });
  it('zone abbreviations', () => {
    expect(zoneAbbreviation('Australia/Perth', new Date('2026-01-15T00:00:00Z'))).toBe('AWST');
  });
});

describe('format - text', () => {
  it('numbers, initials and plurals', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(null)).toBe('—');
    expect(initials("Sarah O'Neil")).toBe('SO');
    expect(initials('Cher')).toBe('C');
    expect(initials('')).toBe('?');
    expect(pluralise(1, 'booking')).toBe('1 booking');
    expect(pluralise(3, 'booking')).toBe('3 bookings');
    expect(pluralise(2, 'space')).toBe('2 spaces');
  });
});
