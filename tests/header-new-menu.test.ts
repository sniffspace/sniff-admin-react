import { describe, expect, it } from 'vitest';
import { MODULES } from '@/data/modules';

describe('header New menu', () => {
  it('offers space and dog creation while bookings remain available through navigation', () => {
    const shortcuts = MODULES.flatMap(module => module.quickCreate ? [module.quickCreate.path] : []);
    expect(shortcuts).toEqual(expect.arrayContaining(['/spaces/new', '/dogs/new']));
    expect(shortcuts).not.toContain('/bookings/new');
    expect(MODULES.find(module => module.key === 'bookings')?.path).toBe('/bookings');
    expect(MODULES.find(module => module.key === 'bookingCalendar')?.path).toBe('/bookings/calendar');
  });
});
