/*
 * Reading one moment in every clock that matters to this site.
 *
 * The admin shows a time once, in the site's own clock, exactly as it always has.
 * Hovering it opens the conversion card (owner, 4 Dec 2026, "stripe ki tarah"):
 * the computer the admin is sitting at, every Australian state and territory, and
 * UTC - so nobody has to work out in their head what 11 pm in Sydney was in Perth.
 *
 * Two kinds of value arrive from the server:
 *  - a real instant (an ISO time, or one the browser can parse as an instant);
 *  - a legacy wall clock: dtm_user, dtm_log and dtm_rolls keep the Sydney clock
 *    read that PHP's date() wrote, and the API hands it over as if it were UTC.
 *    For those the instant is worked out by reading the text AS the Sydney clock,
 *    which is what instantOfWall does - never by shifting it a second time.
 */
import { SITE_ZONE } from './format';

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
const partsFormatter = (zone: string) => {
  let found = partsFormatters.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    partsFormatters.set(zone, found);
  }
  return found;
};

/** The wall clock of an instant in a zone, as the UTC milliseconds of those same numbers. */
function wallMsIn(date: Date, zone: string): number {
  const parts = partsFormatter(zone).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  /* "24" is how some runtimes write midnight when hour12 is off. */
  return Date.UTC(value('year'), value('month') - 1, value('day'), value('hour') % 24, value('minute'), value('second'));
}

/**
 * How far a zone is from UTC at one instant, in milliseconds.
 *
 * @param {Date} date - The instant.
 * @param {string} zone - An IANA zone name.
 * @returns {number} The offset in milliseconds (Sydney in summer: +39,600,000).
 */
export function zoneOffsetMs(date: Date, zone: string): number {
  return wallMsIn(date, zone) - date.getTime();
}

/**
 * The instant a wall-clock reading names in a zone. Used for the legacy columns
 * whose text is the Sydney clock the old site wrote.
 *
 * @param {string | Date | null | undefined} value - The reading, e.g. "2026-12-04 15:17:17" or the same shipped as if UTC.
 * @param {string} [zone=SITE_ZONE] - The clock the reading was taken on.
 * @returns {Date | null} The instant, or null when the value is not a time.
 */
export function instantOfWall(value: string | Date | null | undefined, zone: string = SITE_ZONE): Date | null {
  if (!value) return null;
  const text = value instanceof Date ? value.toISOString() : String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text);
  if (!match) return null;
  const [, y, mo, d, h, mi, s] = match;
  const wallMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s || 0));
  /* The offset is read at the guess, then at the answer: one correction settles the hour a zone puts its clocks back. */
  const first = wallMs - zoneOffsetMs(new Date(wallMs), zone);
  const settled = wallMs - zoneOffsetMs(new Date(first), zone);
  return new Date(settled);
}

/** The instant of a value the browser can read as one ("2026-12-04T04:17:17Z"). */
export function instantOf(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value).trim().replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The zone the browser itself is set to, e.g. "Asia/Kolkata". */
export const browserZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};
