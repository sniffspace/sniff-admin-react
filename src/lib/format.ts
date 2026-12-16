/**
 * Display formatting, in one place so every screen agrees: money in Australian
 * dollars from cents, dates in a NAMED clock (the site's or a space's), numbers
 * with en-AU grouping. Nothing here guesses a zone: a caller that shows a
 * booking passes the booking's zone; a site timestamp uses SITE_ZONE.
 */
import type { Cents, IsoDate, IsoDateTime, StatusDef } from '@/types';

/**
 * The status a row shows, or a plain neutral one when the server did not send a status this
 * build knows. A list must never lose its whole screen because one row's status is missing -
 * an API that has not caught up with the app, mid-deploy or in development, sends exactly that.
 *
 * @param status - The status the server supplied for the row, if any.
 * @param instead - What to show on the badge when there is none.
 * @returns A status that is always safe to render.
 */
export function knownStatus(status: StatusDef | null | undefined, instead: string): StatusDef {
  return status ?? { tone: 'neutral', label: instead || 'Unknown' };
}

/**
 * Capitalises the first letter of display text while preserving the rest of its casing.
 *
 * @param value - The label or name supplied by the server.
 * @returns The formatted display text.
 */
export function upperFirst(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/^\p{Ll}/u, letter => letter.toLocaleUpperCase('en-AU'));
}

export const SITE_ZONE = 'Australia/Sydney';
export const LOCALE = 'en-AU';

const money = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'AUD' });
const number = new Intl.NumberFormat(LOCALE);

/** 1234 -> "$12.34"; null/undefined -> "—". Cents must be an integer; anything else is shown as "—". */
export function formatMoney(cents: Cents | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isInteger(cents)) return '—';
  return money.format(cents / 100);
}

/**
 * What a money box may hold while the admin types or pastes: digits and one point, at most two
 * decimals and `maxWhole` whole dollars. Letters, symbols and a minus sign never get in, and a
 * leading point becomes "0." (owner, 26 Nov 2026: "Refund ($) only allowed money not text").
 */
export function moneyTyping(text: string, maxWhole = 6): string {
  const clean = String(text ?? '').replace(/[^0-9.]/g, '');
  const dot = clean.indexOf('.');
  const whole = (dot === -1 ? clean : clean.slice(0, dot)).slice(0, maxWhole);
  if (dot === -1) return whole;
  const part = clean.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  return `${whole || '0'}.${part}`;
}

/** "12.34" or 12.34 (dollars, from a form) -> 1234 cents; blank -> null; not a number -> NaN. */
export function toCents(dollars: string | number | null | undefined): number | null {
  if (dollars === null || dollars === undefined || dollars === '') return null;
  const value = typeof dollars === 'number' ? dollars : Number(String(dollars).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * 100);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return number.format(value);
}

function parseInstant(value: IsoDateTime | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const dayFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: SITE_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' });

/** Formats the Sydney calendar date of an instant for display. */
export function formatSiteDay(value: IsoDateTime | Date | null | undefined): string {
  const date = parseInstant(value);
  return date ? dayFormat.format(date) : '—';
}

function partsIn(date: Date, zone: string): { day: string; month: string; year: string; hour: number; minute: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: get('day'), month: get('month'), year: get('year'), hour: Number(get('hour')) % 24, minute: get('minute') };
}

/** An instant shown in a zone: "24/10/2026, 2:05 pm". */
export function formatDateTime(value: IsoDateTime | Date | null | undefined, zone: string = SITE_ZONE): string {
  const date = parseInstant(value);
  if (!date) return '—';
  const p = partsIn(date, zone);
  const hour12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
  const ampm = p.hour < 12 ? 'am' : 'pm';
  return `${p.day}/${p.month}/${p.year}, ${hour12}:${p.minute} ${ampm}`;
}

/** The time part of an instant: "2:05 pm". */
export const formatClock = (value: IsoDateTime | Date, zone: string = SITE_ZONE): string => formatDateTime(value, zone).split(', ').at(-1)!;

/**
 * Formats the calendar fields written by the site's legacy Sydney clock.
 *
 * @param value - A database wall time or the same fields serialised as UTC.
 * @returns The stored date and time in the site's display format.
 */
export function formatWallClock(value: IsoDateTime | Date | null | undefined): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value)) {
    // An explicit UTC carrier keeps the browser's own zone out of the stored calendar fields.
    return formatDateTime(`${value.replace(' ', 'T')}Z`, 'UTC');
  }
  return formatDateTime(value, 'UTC');
}

/** A calendar day (`YYYY-MM-DD`, no zone) shown as "24/10/2026". Never shifted by a zone. */
export function formatDay(value: IsoDate | null | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return '—';
  const [, y, m, d] = match;
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '—';
  const date = new Date(Date.UTC(Number(y), month - 1, day));
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() !== month - 1) return '—';
  return `${d}/${m}/${y}`;
}

/** "7:00 AM" style labels the app stores for opening hours, shown as "7:00 am". */
export function formatTimeLabel(value: string | null | undefined): string {
  if (!value) return '—';
  const match = /^\s*(\d{1,2}):(\d{2})\s*(am|pm)?\s*$/i.exec(value);
  if (!match) return value;
  const [, h, mm, ap] = match;
  return ap ? `${Number(h)}:${mm} ${ap.toLowerCase()}` : `${Number(h)}:${mm}`;
}

/** "3 minutes ago", "in 2 days" - for last-activity columns. */
export function formatRelative(value: IsoDateTime | Date | null | undefined, now: Date = new Date()): string {
  const date = parseInstant(value);
  if (!date) return '—';
  const diffSeconds = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
  if (abs < 60) return rtf.format(diffSeconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSeconds / 86400), 'day');
  return formatDateTime(date);
}

/** Short zone label beside a time when it is not the site clock: "AWST". */
export function zoneAbbreviation(zone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat(LOCALE, { timeZone: zone, timeZoneName: 'short' }).formatToParts(at);
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? zone;
}

/** Omits internal row numbers from generated ledger descriptions shown to administrators. */
export function formatLedgerDescription(value: string): string {
  return value
    .replace(/^(Debit of credit|Reversal of transaction|Correction of transaction) #\d+\b/i, '$1')
    .replace(/^(Debit recorded against (?:guest|host) credit) #\d+\b/i, '$1');
}

/** Initials for an avatar: "Sarah O'Neil" -> "SO". */
export function initials(name: string | null | undefined): string {
  const words = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = words[0]?.[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

/** Plural helper: pluralise(1, 'booking') -> "1 booking"; (3, 'booking') -> "3 bookings". */
export function pluralise(count: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}
