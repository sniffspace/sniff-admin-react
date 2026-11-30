import { SITE_ZONE } from '@/lib/format';
import { MONTH_NAMES } from './api';

/** The Sydney month it is now. */
export function sydneyMonth(at: Date = new Date()): { month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-AU', { timeZone: SITE_ZONE, year: 'numeric', month: 'numeric' }).formatToParts(at);
  return { month: Number(parts.find((p) => p.type === 'month')?.value), year: Number(parts.find((p) => p.type === 'year')?.value) };
}

/** The month a payout normally settles: the one before this Sydney month. */
export function previousMonth(at: Date = new Date()): { month: number; year: number } {
  const { month, year } = sydneyMonth(at);
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

/** Years the pickers offer: from the site's first payouts (2021) to this year. */
export function yearOptions(at: Date = new Date()): number[] {
  const last = sydneyMonth(at).year;
  const out: number[] = [];
  for (let y = last; y >= 2021; y -= 1) out.push(y);
  return out;
}

export const monthLabel = (month: number, year: number) => `${MONTH_NAMES[month - 1] ?? ''} ${year}`;

/** A month and year read from the address, or the default. */
export function readMonth(month: unknown, year: unknown, fallback = previousMonth()): { month: number; year: number } {
  const m = Number(month);
  const y = Number(year);
  return Number.isInteger(m) && m >= 1 && m <= 12 && Number.isInteger(y) && y >= 2020 && y <= 2100 ? { month: m, year: y } : fallback;
}
