import { expect, it } from 'vitest';
import { buildNav } from '@/data/nav';
import { moduleForPath } from '@/data/modules';

it('separates role management visibility from activity log access', () => {
  const admin = buildNav(key => key === 'admins.view');
  expect(admin.flatMap(section => section.items.map(item => item.path))).toEqual(['/admins', '/roles']);
  const audit = buildNav(key => key === 'logs.view');
  expect(audit.flatMap(section => section.items.map(item => item.path))).toEqual(['/system/logs']);
  expect(buildNav(() => false)).toHaveLength(0);
});

it('follows the current editor and nested page when highlighting the active module', () => {
  expect(moduleForPath('/Roles/7')?.key).toBe('roles');
  expect(moduleForPath('/marketing/pages/about/edit')?.key).toBe('pages');
  expect(moduleForPath('/bookings/calendar')?.key).toBe('bookingCalendar');
});
