/*
 * Calendar days for the admin's date fields (DatePicker): plain 'YYYY-MM-DD' strings on the site's calendar,
 * read from what a person types, kept in the dd/mm/yyyy shape while typing, and moved by days or months.
 */
/* Days are plain 'YYYY-MM-DD' strings (the site's calendar day), never Date objects with a time, so a chosen
   day can never shift across a time zone. */
export type Day = string;
const pad = (n: number) => String(n).padStart(2, '0');
export const toDay = (year: number, month0: number, date: number): Day => {
  const t = new Date(Date.UTC(year, month0, date));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
export const partsOf = (day: Day) => day.split('-').map(Number) as [number, number, number];
export const addDays = (day: Day, n: number): Day => {
  const [y, m, d] = partsOf(day);
  return toDay(y, m - 1, d + n);
};
/** The same day n months on, or the month's last day when it is shorter (31 Jan + 1 month = 28/29 Feb). */
export const addMonths = (day: Day, n: number): Day => {
  const [y, m, d] = partsOf(day);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return toDay(y, m - 1 + n, Math.min(d, last));
};
/** The day's place in an Australian week: 0 for Monday to 6 for Sunday. */
export const weekdayOf = (day: Day) => {
  const [y, m, d] = partsOf(day);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export const longLabel = (day: Day) => {
  const [y, m, d] = partsOf(day);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};

/**
 * Today on the site's calendar (Sydney), the day the server checks dates against.
 *
 * @returns {string} Today as 'YYYY-MM-DD'.
 */
export function siteToday(): Day {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/**
 * Reads what a person typed as a calendar day: "dd/mm/yyyy" (the admin's format, one or two digits for the day
 * and month) or "yyyy-mm-dd". A day that does not exist (31/02/2026) is not a day.
 *
 * @param {string} text - The typed text.
 * @returns {string | null} The day as 'YYYY-MM-DD', or null when the text is not a real day.
 */
export function parseTypedDay(text: string): Day | null {
  const raw = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const au = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (!iso && !au) return null;
  const [year, month, date] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [Number(au![3]), Number(au![2]), Number(au![1])];
  if (month < 1 || month > 12 || date < 1) return null;
  const day = toDay(year, month - 1, date);
  return partsOf(day)[1] === month && partsOf(day)[2] === date && partsOf(day)[0] === year ? day : null;
}

/**
 * Keeps typed text in the dd/mm/yyyy shape as the person types: digits only get their slashes added; text
 * that already has slashes keeps them (so "1/2/2026" works); a pasted 'yyyy-mm-dd' is turned around.
 *
 * @param {string} text - The text in the box after the keystroke.
 * @returns {string} The text to show.
 */
export function maskTypedDay(text: string): string {
  const raw = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-');
    return `${d}/${m}/${y}`;
  }
  if (raw.includes('/')) {
    const parts = raw.split('/').slice(0, 3);
    return parts.map((part, i) => part.replace(/\D/g, '').slice(0, i === 2 ? 4 : 2)).join('/');
  }
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length > 4) return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  if (digits.length > 2) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return digits;
}
