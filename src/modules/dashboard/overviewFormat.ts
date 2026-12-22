import { formatDay, formatMoney, LOCALE } from '@/lib/format';
import { saveFile } from '@/lib/http';
import type { DashboardSummary, Period } from './api';

/**
 * Labels a reporting period using the dates from the Sydney calendar.
 *
 * @param period - The server period key.
 * @param day - A calendar day within the period.
 * @param long - Whether to use a full month and year.
 * @returns The period label for a control, card or comparison.
 */
export function periodName(period: Period, day: string, long = false): string {
  if (formatDay(day) === '—') return '';
  const date = new Date(day + 'T00:00:00Z');
  switch (period) {
    case 'last_7_days': return long ? 'Last 7 days' : '7d';
    case 'last_30_days': return long ? 'Last 30 days' : '30d';
    case 'this_year': return String(date.getUTCFullYear());
    case 'this_quarter': return 'Q' + (Math.floor(date.getUTCMonth() / 3) + 1) + (long ? ' ' + date.getUTCFullYear() : '');
    case 'custom': return 'Custom dates';
    default: return date.toLocaleDateString(LOCALE, { timeZone: 'UTC', month: long ? 'long' : 'short', year: long ? 'numeric' : undefined });
  }
}

/**
 * Says when something happened within a reporting period, as the end of a sentence.
 *
 * @param period - The server period key.
 * @param day - A calendar day within the period.
 * @returns Words such as "in Mar", "in the last 7 days" or "in these dates".
 */
export function withinPeriod(period: Period, day: string): string {
  if (period === 'custom') return 'in these dates';
  if (period === 'last_7_days' || period === 'last_30_days') return 'in the ' + periodName(period, day, true).toLowerCase();
  return 'in ' + periodName(period, day);
}

/**
 * Escapes a dashboard cell for a spreadsheet without changing numeric values.
 *
 * @param value - An aggregate or a reporting label.
 * @returns The quoted, inert CSV field.
 */
function csvField(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  const prefix = /^\s*[=+@-]/.test(text) && !/^-\d+(?:\.\d+)?$/.test(text) ? "'" : '';
  return '"' + prefix + text.replaceAll('"', '""') + '"';
}

/**
 * Saves only dashboard aggregates. Booking references, venues and identities stay out of exports.
 *
 * @param summary - The authorised server response for the current selection.
 * @returns Nothing.
 */
export function exportOverview({ tiles, filters, overview }: DashboardSummary): void {
  if (!overview) return;
  const { flow, bank } = overview;
  const dollars = (cents?: number | null) => cents == null ? '' : formatMoney(cents).replace(/[$,]/g, '');
  const rows = [
    ['Metric', 'Value', 'Scope'], ['From', filters.from], ['To', filters.to], ['State', filters.state ?? 'All states'],
    ['Total users', tiles.customers?.total, 'All states'], ['Verified', tiles.customers?.verified, 'All states'],
    ['Unverified', tiles.customers?.unverified, 'All states'], ['Registered dogs', tiles.dogs?.total, 'All states'],
    ['Suspension due', overview.suspension_due, 'All states'], ['Active spaces', tiles.spaces?.live],
    ['Inactive spaces', tiles.spaces?.not_live], ['Completed bookings', tiles.money?.current.bookings],
    ['Hosts missing bank details', overview.missing_bank_hosts, 'This month, all states'],
    ['Gross sales (AUD)', dollars(flow?.sales_cents)], ['Host earnings (AUD)', dollars(flow?.host_cents)],
    ['SniffSpace fee (AUD)', dollars(flow?.commission_cents)], ['Guest processing fee (AUD)', dollars(flow?.processing_cents)],
    ['Stripe fees (AUD)', dollars(flow?.stripe_cents)], ['PayPal fees (AUD)', dollars(flow?.paypal_cents)],
    ['Net SS profit (AUD)', dollars(flow?.net_cents)], ['SS Bank balance (AUD)', dollars(bank?.balance_cents), 'All time, all states'],
    ['Credits in (AUD)', dollars(bank?.credits_cents), 'All states'], ['Refunds out (AUD)', dollars(bank?.refunds_cents), 'All states'],
    ['Admin credits (AUD)', dollars(bank?.admin_credits_cents), 'All states'],
  ];
  const csv = rows.map(([label, value, scope]) => [label, value, scope].map(csvField).join(',')).join('\r\n');
  saveFile(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), `dashboard-${filters.from}-${filters.to}.csv`);
}
