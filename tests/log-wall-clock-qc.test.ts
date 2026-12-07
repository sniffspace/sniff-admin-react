import { describe, expect, it } from 'vitest';
import { formatWallClock } from '@/lib/format';
import { instantOfWall } from '@/lib/zones';

describe('activity log Sydney wall times', () => {
  it('keeps the stored day and clock in both SQL and zone-free ISO responses', () => {
    expect(formatWallClock('2026-12-04 12:00:01')).toBe('04/12/2026, 12:00 pm');
    expect(formatWallClock('2026-12-04T00:05:09.125')).toBe('04/12/2026, 12:05 am');
    expect(instantOfWall('2026-12-04 00:05:09')?.toISOString()).toBe('2026-12-03T13:05:09.000Z');
  });

  it('keeps the legacy UTC-shaped response and handles absent times', () => {
    expect(formatWallClock('2026-07-04T12:00:01.000Z')).toBe('04/07/2026, 12:00 pm');
    expect(instantOfWall('2026-07-04 12:00:01')?.toISOString()).toBe('2026-07-04T02:00:01.000Z');
    expect(formatWallClock(null)).toBe('—');
    expect(formatWallClock('invalid')).toBe('—');
  });
});
