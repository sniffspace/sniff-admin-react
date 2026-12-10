import type { Permission } from '@/types';

/**
 * Every permission the admin knows, grouped for the role-matrix screen. The API
 * holds the SAME list (node-admin/src/config/permissions.js) and refuses a key
 * that is not on it, so a typo here cannot grant anything.
 */
export interface PermissionDef {
  key: Permission;
  label: string;
  group: string;
  /** A permission that reveals private data or moves money is marked, and the matrix shows it so. */
  sensitive?: boolean;
}

export const PERMISSIONS: readonly PermissionDef[] = [
  { key: 'dashboard.view', label: 'See the dashboard', group: 'Dashboard' },

  { key: 'customers.view', label: 'See customers', group: 'Customers' },
  { key: 'customers.edit', label: 'Edit customers (details, flags, status)', group: 'Customers' },
  { key: 'customers.delete', label: 'Delete customers', group: 'Customers' },
  { key: 'customers.identity', label: 'Reveal real email / mobile (behind the access code)', group: 'Customers', sensitive: true },
  { key: 'customers.bank', label: 'See and change a customer’s bank details (each look and change is recorded)', group: 'Customers', sensitive: true },
  { key: 'customers.sessions', label: 'See and end a customer’s sessions', group: 'Customers' },
  { key: 'customers.impersonate', label: 'View as customer (open their account)', group: 'Customers', sensitive: true },
  { key: 'customers.export', label: 'Export customers to CSV', group: 'Customers' },

  { key: 'spaces.view', label: 'See spaces', group: 'Spaces' },
  { key: 'spaces.edit', label: 'Add and edit spaces, photos, status', group: 'Spaces' },
  { key: 'spaces.delete', label: 'Delete spaces', group: 'Spaces' },
  { key: 'spaces.calendar', label: 'Edit a space’s calendar', group: 'Spaces' },
  { key: 'spaces.export', label: 'Export spaces to CSV', group: 'Spaces' },

  { key: 'dogs.view', label: 'See dogs', group: 'Dogs' },
  { key: 'dogs.edit', label: 'Add and edit dogs, status, vaccinations', group: 'Dogs' },
  { key: 'dogs.delete', label: 'Delete dogs', group: 'Dogs' },
  { key: 'dogs.export', label: 'Export dogs to CSV', group: 'Dogs' },

  { key: 'bookings.view', label: 'See bookings', group: 'Bookings' },
  { key: 'bookings.create', label: 'Create a booking by hand', group: 'Bookings' },
  { key: 'bookings.edit', label: 'Change a booking (status, times, amounts)', group: 'Bookings' },
  { key: 'bookings.cancel', label: 'Cancel a booking (any status)', group: 'Bookings', sensitive: true },
  { key: 'bookings.refund', label: 'Refund a booking', group: 'Bookings', sensitive: true },
  { key: 'bookings.delete', label: 'Delete a booking', group: 'Bookings', sensitive: true },
  { key: 'bookings.export', label: 'Export bookings to CSV', group: 'Bookings' },

  { key: 'finance.view', label: 'See transactions, ledgers and payouts', group: 'Finance' },
  { key: 'finance.payout', label: 'Mark host payouts as paid', group: 'Finance', sensitive: true },
  { key: 'finance.adjust', label: 'Post a manual ledger adjustment', group: 'Finance', sensitive: true },
  { key: 'finance.invoice', label: 'Generate and resend invoices', group: 'Finance' },
  { key: 'finance.export', label: 'Export transactions to CSV', group: 'Finance' },

  { key: 'discounts.view', label: 'See coupons and gift cards', group: 'Marketing' },
  { key: 'discounts.edit', label: 'Create and edit coupons and gift cards', group: 'Marketing' },
  { key: 'gift_cards.delete', label: 'Delete an unused, unsent admin-issued gift card', group: 'Marketing', sensitive: true },
  { key: 'media.view', label: 'See media items', group: 'Marketing' },
  { key: 'media.edit', label: 'Add, edit, hide and delete media items', group: 'Marketing' },
  { key: 'pages.view', label: 'See the pages and their history', group: 'Marketing' },
  { key: 'pages.edit', label: 'Change, publish and restore the words and pictures of the pages', group: 'Marketing' },
  { key: 'builder.view', label: 'See the page builder: pages, versions and history', group: 'Marketing' },
  { key: 'builder.edit', label: 'Change, discard and restore drafts in the page builder', group: 'Marketing' },
  { key: 'builder.publish', label: 'Publish, schedule and cancel a schedule in the page builder', group: 'Marketing', sensitive: true },
  { key: 'alerts.view', label: 'See space alerts', group: 'Marketing' },
  { key: 'alerts.edit', label: 'Edit and delete space alerts', group: 'Marketing' },
  { key: 'incidents.list', label: 'List guest injury reports', group: 'Reports' },
  { key: 'incidents.view', label: 'Read guest injury reports', group: 'Reports' },
  { key: 'incidents.edit', label: 'Review incident status', group: 'Reports' },
  { key: 'incidents.export', label: 'Export guest injury reports', group: 'Reports' },
  { key: 'reviews.view', label: 'See reviews', group: 'Marketing' },
  { key: 'reviews.edit', label: 'Edit, hide and delete reviews', group: 'Marketing' },

  { key: 'chat.view', label: 'Open any conversation', group: 'Communication', sensitive: true },
  { key: 'chat.edit', label: 'Edit a chat message', group: 'Communication', sensitive: true },
  { key: 'chat.delete', label: 'Delete a chat message', group: 'Communication', sensitive: true },
  { key: 'chat.export', label: 'Export a conversation', group: 'Communication', sensitive: true },
  { key: 'comms.view', label: 'See sent emails, SMS and push notifications', group: 'Communication' },
  { key: 'comms.resend', label: 'Resend an email, SMS or push notification', group: 'Communication', sensitive: true },

  { key: 'logs.view', label: 'See activity logs', group: 'System' },
  { key: 'settings.view', label: 'See general configuration', group: 'System' },
  { key: 'settings.edit', label: 'Change general configuration', group: 'System', sensitive: true },
  { key: 'lookups.view', label: 'See lookup tables', group: 'System' },
  { key: 'lookups.edit', label: 'Edit lookup tables and their images', group: 'System' },
  { key: 'admins.view', label: 'See admin users and roles', group: 'System' },
  { key: 'admins.edit', label: 'Add, edit and deactivate admin users', group: 'System', sensitive: true },
  { key: 'roles.edit', label: 'Change what each role may do', group: 'System', sensitive: true },
] as const;

export const PERMISSION_KEYS: readonly Permission[] = PERMISSIONS.map((p) => p.key);

export const PERMISSION_GROUPS: readonly string[] = [...new Set(PERMISSIONS.map((p) => p.group))];

export function isPermission(value: string): value is Permission {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}
