import type { ModuleDef, Permission } from '@/types';

/**
 * The module registry. The sidebar, the route guard, breadcrumbs and the
 * "+ New" menu all read this one list. A module's screens live under
 * `src/modules/<key>/` and register their routes in `src/modules/index.ts`.
 */
export const MODULES: readonly ModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', path: '/', group: 'Overview', permission: 'dashboard.view', icon: 'LayoutDashboard' },

  { key: 'customers', label: 'Customers', path: '/customers', group: 'People', permission: 'customers.view', icon: 'Users' },
  { key: 'admins', label: 'Admin users', path: '/admins', group: 'System', permission: 'admins.view', icon: 'ShieldCheck', hideInNav: true },
  { key: 'roles', label: 'Roles', path: '/roles', group: 'System', permission: 'admins.view', icon: 'KeyRound', hideInNav: true },

  {
    key: 'spaces',
    label: 'Spaces',
    path: '/spaces',
    group: 'Listings',
    permission: 'spaces.view',
    icon: 'TreePine',
    quickCreate: { label: 'Space', path: '/spaces/new', permission: 'spaces.edit' },
  },
  {
    key: 'dogs',
    label: 'Dogs',
    path: '/dogs',
    group: 'Listings',
    permission: 'dogs.view',
    icon: 'Dog',
    quickCreate: { label: 'Dog draft', path: '/dogs/new', permission: 'dogs.edit' },
  },
  { key: 'reviews', label: 'Reviews', path: '/reviews', group: 'Listings', permission: 'reviews.view', icon: 'Star' },

  {
    key: 'bookings',
    label: 'Bookings',
    path: '/bookings',
    group: 'Bookings',
    permission: 'bookings.view',
    icon: 'CalendarCheck',
  },
  { key: 'bookingCalendar', label: 'Booking calendar', path: '/bookings/calendar', group: 'Bookings', permission: 'bookings.view', icon: 'CalendarDays' },
  /* The old admin's "Guest booking list" (owner, 30 Nov 2026). */
  { key: 'bookingGuests', label: 'Guest booking list', path: '/bookings/guests', group: 'Bookings', permission: 'bookings.view', icon: 'UsersRound' },

  { key: 'transactions', label: 'Transactions', path: '/finance/transactions', group: 'Finance', permission: 'finance.view', icon: 'Receipt' },
  /* Transactions is back in the menu (owner, 27 Nov 2026); Host payouts stays out of it for now,
     with its page still registered so links and breadcrumbs keep working. */
  { key: 'payouts', label: 'Host payouts', path: '/finance/payouts', group: 'Finance', permission: 'finance.view', icon: 'Banknote', hideInNav: true },
  /* The old admin's "Host Completed Payment" menu item is back (owner, 3 Dec 2026): the months already paid. */
  { key: 'payoutsCompleted', label: 'Host completed payments', path: '/finance/payouts/completed', group: 'Finance', permission: 'finance.view', icon: 'BadgeCheck' },

  { key: 'incidents', label: 'Guest Injury Incident Reports', path: '/incident-reports', group: 'Reports', permission: 'incidents.list', icon: 'ClipboardPlus' },

  { key: 'discounts', label: 'Coupons', path: '/marketing/coupons', group: 'Marketing', permission: 'discounts.view', icon: 'BadgePercent' },
  { key: 'giftCards', label: 'Gift cards', path: '/marketing/gift-cards', group: 'Marketing', permission: 'discounts.view', icon: 'Gift' },
  { key: 'alerts', label: 'Space alerts', path: '/marketing/space-alerts', group: 'Marketing', permission: 'alerts.view', icon: 'BellRing' },
  /* The old admin's "Media" (its newsroom module): the press items on the app's News room page (owner, 30 Nov 2026). */
  { key: 'media', label: 'Media', path: '/marketing/media', group: 'Marketing', permission: 'media.view', icon: 'Newspaper' },
  /* Page manager (owner, 8 Dec 2026): the words, section switches and pictures of 21 app pages, changed without an app release. */
  { key: 'pages', label: 'Pages', path: '/marketing/pages', group: 'Marketing', permission: 'pages.view', icon: 'FileText' },

  { key: 'chat', label: 'Chat', path: '/communication/chat', group: 'Communication', permission: 'chat.view', icon: 'MessagesSquare' },
  /* Chat is back in the menu (owner, 28 Nov 2026). The sending screen stays out of it for now,
     with its page still registered so links and breadcrumbs keep working. */
  { key: 'comms', label: 'Emails, SMS & push', path: '/communication/messages', group: 'Communication', permission: 'comms.view', icon: 'Send', hideInNav: true },

  { key: 'logs', label: 'Activity logs', path: '/system/logs', group: 'System', permission: 'logs.view', icon: 'ScrollText' },
  { key: 'settings', label: 'General configuration', path: '/system/settings', group: 'System', permission: 'settings.view', icon: 'Settings2', hideInNav: true },
  { key: 'lookups', label: 'Lookup tables', path: '/system/lookups', group: 'System', permission: 'lookups.view', icon: 'Table2', hideInNav: true },
] as const;

export type ModuleKey = (typeof MODULES)[number]['key'];

export function moduleByKey(key: ModuleKey): ModuleDef {
  const found = MODULES.find((m) => m.key === key);
  if (!found) throw new Error(`Unknown module ${key}`);
  return found;
}

/**
 * Menu groups switched off for now (owner, 26 Nov 2026: "abhi zaroorat nhi", then "Finance menu
 * hidden as well). Their pages and routes stay, so links from other screens and the breadcrumbs
 * keep working; take a group off this list to bring its menu back.
 */
/* Owner, 30 Nov 2026: Coupons, Gift cards and Space alerts are back in the menu ("giftcard or coupon bhi", "space alerts bhi bana do"). */
/* Owner, 5 Dec 2026: the Activity logs menu is back ("logs menu missing hai"). The rest of System
   stays out of the menu as asked on 26 Nov, so the group is shown and its other modules carry
   hideInNav; their pages stay registered, so links and breadcrumbs keep working. */
export const HIDDEN_GROUPS: ReadonlySet<string> = new Set();

/** Modules the session may open, in registry order. */
export function visibleModules(can: (...p: Permission[]) => boolean): ModuleDef[] {
  return MODULES.filter((m) => !m.hideInNav && !HIDDEN_GROUPS.has(m.group) && can(m.permission));
}

/** The longest module path that owns a pathname (`/bookings/calendar` beats `/bookings`). */
export function moduleForPath(pathname: string): ModuleDef | undefined {
  return [...MODULES]
    .sort((a, b) => b.path.length - a.path.length)
    .find((m) => (m.path === '/' ? pathname === '/' : pathname === m.path || pathname.startsWith(`${m.path}/`)));
}
