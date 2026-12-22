import type { ModuleDef, Permission } from '@/types';

/**
 * The module registry. The sidebar, the route guard, breadcrumbs and the
 * "+ New" menu all read this one list. A module's screens live under
 * `src/modules/<key>/` and register their routes in `src/modules/index.ts`.
 */
export const MODULES: readonly ModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', path: '/', group: 'Overview', permission: 'dashboard.view', icon: 'LayoutDashboard' },

  { key: 'customers', label: 'Users', noun: 'user', path: '/customers', group: 'Operations', permission: 'customers.view', icon: 'Users' },
  { key: 'admins', label: 'Admin users', noun: 'admin user', path: '/admins', group: 'System', permission: 'admins.view', icon: 'ShieldCheck' },
  { key: 'roles', label: 'Roles and permissions', path: '/roles', group: 'System', permission: 'admins.view', icon: 'KeyRound' },

  {
    key: 'spaces',
    label: 'Spaces', noun: 'space', named: ['logs'],
    path: '/spaces',
    group: 'Operations',
    permission: 'spaces.view',
    icon: 'TreePine',
    quickCreate: { label: 'Space', path: '/spaces/new', permission: 'spaces.edit' },
  },
  {
    key: 'dogs',
    label: 'Dogs', noun: 'dog',
    path: '/dogs',
    group: 'Operations',
    permission: 'dogs.view',
    icon: 'Dog',
    quickCreate: { label: 'Dog draft', path: '/dogs/new', permission: 'dogs.edit' },
  },
  { key: 'reviews', label: 'Reviews', noun: 'review', path: '/reviews', group: 'Listings', permission: 'reviews.view', icon: 'Star' },

  {
    key: 'bookings',
    label: 'Bookings', noun: 'booking',
    path: '/bookings',
    group: 'Operations',
    permission: 'bookings.view',
    icon: 'CalendarCheck',
  },
  { key: 'bookingCalendar', label: 'Booking calendar', path: '/bookings/calendar', group: 'Bookings', permission: 'bookings.view', icon: 'CalendarDays' },
  /* The old admin's "Guest booking list" (owner, 30 Nov 2026). */
  { key: 'bookingGuests', label: 'Guest booking list', path: '/bookings/guests', group: 'Bookings', permission: 'bookings.view', icon: 'UsersRound' },

  { key: 'transactions', label: 'Transactions', path: '/finance/transactions', group: 'Finance', permission: 'finance.view', icon: 'Receipt' },
  /* Transactions is back in the menu (owner, 27 Nov 2026); Host payouts stays out of it for now,
     with its page still registered so links and breadcrumbs keep working. */
  { key: 'payouts', label: 'Host payouts', noun: 'host payout', path: '/finance/payouts', group: 'Finance', permission: 'finance.view', icon: 'Banknote', hideInNav: true },
  /* The old admin's "Host Completed Payment" menu item is back (owner, 3 Dec 2026): the months already paid. */
  { key: 'payoutsCompleted', label: 'Host payments', noun: 'host payment', path: '/finance/payouts/completed', group: 'Finance', permission: 'finance.view', icon: 'BadgeCheck' },

  { key: 'ssBank', label: 'SS Bank', path: '/finance/ss-bank', group: 'Finance', permission: 'finance.view', icon: 'Landmark' },

  { key: 'incidents', label: 'Guest Injury Incident Reports', noun: 'incident report', path: '/incident-reports', group: 'Reports', permission: 'incidents.list', icon: 'ClipboardPlus' },

  { key: 'discounts', label: 'Coupons', noun: 'coupon', path: '/marketing/coupons', group: 'Marketing', permission: 'discounts.view', icon: 'BadgePercent' },
  { key: 'giftCards', label: 'Gift cards', noun: 'gift card', path: '/marketing/gift-cards', group: 'Marketing', permission: 'discounts.view', icon: 'Gift' },
  { key: 'alerts', label: 'Space alerts', noun: 'space alert', path: '/marketing/space-alerts', group: 'Marketing', permission: 'alerts.view', icon: 'BellRing' },
  /* The old admin's "Media" (its newsroom module): the press items on the app's News room page (owner, 30 Nov 2026). */
  { key: 'media', label: 'Media', noun: 'media item', path: '/marketing/media', group: 'Marketing', permission: 'media.view', icon: 'Newspaper' },
  /* Page manager (owner, 8 Dec 2026): the words, section switches and pictures of 21 app pages, changed without an app release. */
  { key: 'pages', label: 'Pages', noun: 'page', named: ['site'], path: '/marketing/pages', group: 'Marketing', permission: 'pages.view', icon: 'FileText' },

  { key: 'chat', label: 'Chat', noun: 'conversation', path: '/communication/chat', group: 'Communication', permission: 'chat.view', icon: 'MessagesSquare' },
  /* Chat is back in the menu (owner, 28 Nov 2026). The sending screen stays out of it for now,
     with its page still registered so links and breadcrumbs keep working. */
  { key: 'comms', label: 'Emails, SMS & push', path: '/communication/messages', group: 'Communication', permission: 'comms.view', icon: 'Send', hideInNav: true },

  { key: 'logs', label: 'Activity logs', noun: 'activity log', path: '/system/logs', group: 'System', permission: 'logs.view', icon: 'ScrollText' },
  { key: 'settings', label: 'Config', path: '/system/settings', group: 'System', permission: 'settings.view', icon: 'Settings2' },
  { key: 'lookups', label: 'Lookup tables', path: '/system/lookups', group: 'System', permission: 'lookups.view', icon: 'Table2', hideInNav: true },
] as const;

export type ModuleKey = (typeof MODULES)[number]['key'];

export function moduleByKey(key: ModuleKey): ModuleDef {
  const found = MODULES.find((m) => m.key === key);
  if (!found) throw new Error(`Unknown module ${key}`);
  return found;
}

/* Only released screens appear in the menu, subject to their own permissions. */
export const HIDDEN_GROUPS: ReadonlySet<string> = new Set();

/** Modules the session may open, in registry order. */
export function visibleModules(can: (...p: Permission[]) => boolean): ModuleDef[] {
  return MODULES.filter((m) => !m.hideInNav && !HIDDEN_GROUPS.has(m.group) && can(m.permission));
}

/** The longest module path that owns a pathname (`/bookings/calendar` beats `/bookings`). */
/**
 * The name of the screen at an address, for the top bar: the module's own name on its list, and
 * "New user", "View user" or "Edit user" on the screens of one record (owner, 22 Dec 2026).
 *
 * @param {string} pathname - The address of the screen.
 * @returns {string | undefined} The screen's name, or undefined when no module owns the address.
 */
export function screenLabel(pathname: string): string | undefined {
  const module = moduleForPath(pathname);
  if (!module) return undefined;
  const rest = pathname.toLowerCase().slice(module.path.length).split('/').filter(Boolean);
  const [first, second] = rest;
  if (!first || !module.noun || module.named?.includes(first)) return module.label;
  if (rest.length === 1) return first === 'new' ? `New ${module.noun}` : `View ${module.noun}`;
  if (rest.length === 2 && second === 'edit') return `Edit ${module.noun}`;
  /* A screen further down (a record's calendar, its logs) keeps the module's name rather than a guess. */
  return module.label;
}

export function moduleForPath(pathname: string): ModuleDef | undefined {
  pathname = pathname.toLowerCase();
  return [...MODULES]
    .sort((a, b) => b.path.length - a.path.length)
    .find((m) => (m.path === '/' ? pathname === '/' : pathname === m.path || pathname.startsWith(`${m.path}/`)));
}
