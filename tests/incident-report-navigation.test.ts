import { describe, expect, it } from 'vitest';
import { buildNav } from '@/data/nav';
import { moduleForPath } from '@/data/modules';

describe('guest injury report navigation', () => {
  it('lists the report once under Reports and keeps its detail link in that section', () => {
    const groups = buildNav(() => true);
    expect(groups.filter(group => group.items.some(item => item.key === 'incidents')).map(group => group.group)).toEqual(['Reports']);
    expect(moduleForPath('/incident-reports/7')?.group).toBe('Reports');
  });
  it('hides the Reports section from a booking-only role', () => {
    const groups = buildNav(permission => permission === 'bookings.view');
    expect(groups.some(group => group.group === 'Reports')).toBe(false);
  });
});
