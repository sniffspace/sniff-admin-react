import { describe, expect, it } from 'vitest';
import { formatDateTime, formatDay, formatWallClock } from '@/lib/format';

describe('numeric Australian display dates', () => {
  it('pads single digits and preserves the calendar day on leap day', () => {
    expect(formatDay('2026-09-05')).toBe('05/09/2026');
    expect(formatDay('2024-02-29')).toBe('29/02/2024');
    expect(formatDay('2026-02-29')).toBe('—');
  });

  it('uses the correct day either side of midnight for each clock', () => {
    const instant = '2026-09-04T15:05:00Z';
    expect(formatDateTime(instant, 'Australia/Sydney')).toBe('05/09/2026, 1:05 am');
    expect(formatDateTime(instant, 'Australia/Perth')).toBe('04/09/2026, 11:05 pm');
    expect(formatWallClock(instant)).toBe('04/09/2026, 3:05 pm');
  });
});
