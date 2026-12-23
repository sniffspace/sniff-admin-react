import type { CalendarEntry } from './api';
import { CALENDAR_DAYS as DAYS, tidyTime as tidy } from './reviewChanges';
import type { CalendarDay as Day, CalendarWeekForm as Week } from './reviewChanges';

/* The calendar editor's own checks. They follow the app server's rules, so a mistake is shown on
   the screen, at the control it belongs to, before anything is sent. */

const DAY_MINUTES = 24 * 60;
/* The longest an opening may run past midnight, as the app's own check has it. */
const MAX_OVERNIGHT_MINUTES = 12 * 60;
/* The most blocks one calendar can hold: the app's server refuses a longer list. */
export const MAX_BLOCKS = 100;

/** What is wrong with each day of the week, by day. */
export type DayProblems = { [K in Day]?: string | undefined };
/** The "Block a date" form. */
export type BlockDraft = { range: { from?: string; to?: string } | undefined; closed: boolean; from: string; to: string; repeat: boolean };
/** What is wrong with the block form, by the control it belongs to. */
export type BlockProblems = { range?: string | undefined; to?: string | undefined };

/**
 * Reads a time written the way the app writes it ("7:00 AM").
 *
 * @param label - The time as shown.
 * @returns Minutes from midnight, or null when it is not a time.
 */
export const minutes = (label: string): number | null => {
  const m = tidy(label).match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!m) return null;
  return ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};

/**
 * Works out when an opening closes, the way the app's server reads it: an opening may close at
 * midnight, or run up to twelve hours past it.
 *
 * @param start - When it opens, in minutes from midnight.
 * @param end - The closing time chosen, in minutes from midnight.
 * @returns The closing time in minutes from that day's midnight, or null when it does not end after it starts.
 */
export const closingMinutes = (start: number, end: number): number | null => {
  if (start === end) return null;
  if (end > start) return end;
  if (end === 0) return DAY_MINUTES;
  return end + DAY_MINUTES - start <= MAX_OVERNIGHT_MINUTES ? end + DAY_MINUTES : null;
};

/**
 * Finds what is wrong with each day's opening hours, by the rules the app's server applies.
 *
 * @param week - The week as the editor holds it.
 * @returns The first problem of every day that has one.
 */
export const weekProblems = (week: Week): DayProblems => {
  const found: DayProblems = {};
  for (const d of DAYS) {
    const openings: { start: number; end: number }[] = [];
    for (const win of week[d]) {
      const start = minutes(win.from);
      const chosenEnd = minutes(win.to);
      if (start === null || chosenEnd === null) {
        found[d] = `${d}: choose both times for every opening.`;
        break;
      }
      const end = closingMinutes(start, chosenEnd);
      if (end === null) {
        found[d] = `${d}: an opening must end after it starts.`;
        break;
      }
      openings.push({ start, end });
    }
    if (found[d]) continue;
    openings.sort((a, b) => a.start - b.start);
    if (openings.some((opening, i) => i > 0 && opening.start < openings[i - 1]!.end)) found[d] = `Time slots for ${d} cannot overlap.`;
  }
  return found;
};

/**
 * Says what makes a block that block: its days, whether it repeats, and what it closes.
 *
 * @param entry - A block as stored, or as the form builds it.
 * @returns A key two blocks share only when they block the same thing.
 */
const blockKey = (entry: CalendarEntry): string => {
  const ranged = Number(entry.issingleday) === 0;
  const first = String((ranged ? entry.start_date || entry.specialdate : entry.specialdate) ?? '').slice(0, 10);
  const last = String((ranged ? entry.end_date : '') || first).slice(0, 10);
  const closed = Number(entry.mark_as_close) === 1;
  return JSON.stringify([first, last, String(entry.allday ?? '').trim() === '2', closed, closed ? '' : tidy(entry.start_time ?? ''), closed ? '' : tidy(entry.end_time ?? '')]);
};

/**
 * Builds the block the form describes.
 *
 * @param draft - The form's values, with a first date chosen.
 * @param order - The block's place in the list.
 * @returns The block as the app stores one.
 */
export const entryOf = (draft: BlockDraft, order: number): CalendarEntry => {
  const from = draft.range?.from ?? '';
  const to = draft.range?.to && draft.range.to !== from ? draft.range.to : undefined;
  return {
    order,
    allday: draft.repeat ? '2' : '1',
    specialdate: from,
    mark_as_close: draft.closed ? 1 : 0,
    issingleday: to ? 0 : 1,
    ...(to ? { start_date: from, end_date: to } : {}),
    ...(draft.closed ? {} : { start_time: draft.from, end_time: draft.to }),
  };
};

/**
 * Checks the block form before anything is added.
 *
 * @param draft - The form's values.
 * @param listed - Every block already on the list, stored or just added.
 * @param sending - How many blocks the next save would already send.
 * @returns What is wrong, by the control it belongs to; empty when the block can be added.
 */
export const blockProblems = (draft: BlockDraft, listed: CalendarEntry[], sending: number): BlockProblems => {
  const found: BlockProblems = {};
  const from = draft.range?.from;
  if (!from) found.range = 'Choose the date (or dates) to block.';
  else if (draft.repeat && draft.range?.to && draft.range.to !== from) found.range = 'A repeating block is for one day of the week - choose a single date.';
  if (!draft.closed) {
    const start = minutes(draft.from);
    const end = minutes(draft.to);
    if (start === null || end === null || end <= start) found.to = 'The blocked hours must end after they start.';
  }
  if (found.range || found.to) return found;
  const key = blockKey(entryOf(draft, 0));
  if (listed.some((entry) => blockKey(entry) === key)) found.range = 'That block is already on the list.';
  else if (sending >= MAX_BLOCKS) found.range = `A calendar holds up to ${MAX_BLOCKS} blocked dates. Remove one before adding another.`;
  return found;
};
