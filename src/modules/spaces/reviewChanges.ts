// What a save is about to change, in words: the lists the "Review changes" popup shows before a
// space or its calendar is saved (owner, 22 Dec 2026: old beside new, the change marked, and each
// change can be put back). Nothing here reads or writes anything; it only compares two values.
import { formatDay } from '@/lib/format';
import type { CalendarEditor, CalendarEntry, SpaceEditData, SpaceForm } from './api';

/** A run of words; `changed` marks the part that differs from the other side. */
export interface Piece {
  text: string;
  changed: boolean;
}

/** One field as it was and as it will be saved. */
export interface ReviewChange {
  /** Stable name of the change. */
  key: string;
  label: string;
  before: Piece[];
  after: Piece[];
  /** The pieces are entries of a list (ticks, rules), shown one under another. */
  list?: boolean;
  /** False when the change cannot be put back from the popup. */
  revertable?: boolean;
}

type Key = keyof SpaceForm;
type Options = SpaceEditData['options'];

/** A space change, with the form fields that go back together when it is reverted. */
export interface SpaceChange extends ReviewChange {
  fields: Key[];
}

/** A value that changes as one: a time, a price, a choice. */
export const whole = (text: string): Piece[] => (text === '' ? [] : [{ text, changed: true }]);

/** Past this many word pairs a rewrite is marked as one change instead of being compared word by word. */
const MAX_PAIRS = 1_000_000;
/** Fewer shared words than this between two changes read as part of one changed phrase. */
const MIN_SHARED = 3;

/**
 * Finds the words two texts share, in the same order (longest common subsequence).
 *
 * @param a - The words of one text.
 * @param b - The words of the other.
 * @returns For each text, whether each of its words is also in the other.
 */
function sharedWords(a: string[], b: string[]): [boolean[], boolean[]] {
  const inA = a.map(() => false);
  const inB = b.map(() => false);
  if (a.length * b.length > MAX_PAIRS) return [inA, inB];
  /* Cell (i, j): how many words a from i and b from j have in common, in order. */
  const width = b.length + 1;
  const common = new Uint16Array((a.length + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      common[i * width + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    let run = 0;
    while (i + run < a.length && j + run < b.length && a[i + run] === b[j + run]) run += 1;
    if (run >= MIN_SHARED) {
      inA.fill(true, i, i + run);
      inB.fill(true, j, j + run);
    }
    if (run) {
      i += run;
      j += run;
    } else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return [inA, inB];
}

/**
 * Cuts a text into runs of shared and changed words.
 *
 * @param text - The text, spaces and line breaks included.
 * @param shared - For each word, whether the other side has it too.
 * @returns The whole text in pieces. The space beside a mark stays with the plain text, so the mark hugs its words.
 */
function toPieces(text: string, shared: boolean[]): Piece[] {
  const pieces: Piece[] = [];
  let word = 0;
  let gap = '';
  const plain = (part: string) => {
    const last = pieces.at(-1);
    if (last && !last.changed) last.text += part;
    else if (part) pieces.push({ text: part, changed: false });
  };
  for (const part of text.match(/\s+|\S+/g) ?? []) {
    if (!part.trim()) {
      gap = part;
      continue;
    }
    const last = pieces.at(-1);
    if (shared[word]) plain(gap + part);
    else if (last?.changed) last.text += gap + part;
    else {
      plain(gap);
      pieces.push({ text: part, changed: true });
    }
    word += 1;
    gap = '';
  }
  plain(gap);
  return pieces;
}

/**
 * Compares two versions of a text word by word.
 *
 * @param before - The text as it is stored.
 * @param after - The text as it will be saved.
 * @returns Both versions whole, with only the words that differ marked as changed.
 */
export function textPieces(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const a = before.match(/\S+/g) ?? [];
  const b = after.match(/\S+/g) ?? [];
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  /* Only what lies between the shared start and the shared end needs comparing. */
  const [inA, inB] = sharedWords(a.slice(head, a.length - tail), b.slice(head, b.length - tail));
  const whole = (middle: boolean[]) => [...Array<boolean>(head).fill(true), ...middle, ...Array<boolean>(tail).fill(true)];
  return { before: toPieces(before, whole(inA)), after: toPieces(after, whole(inB)) };
}

/**
 * Compares two lists of names, whatever their order.
 *
 * @param before - The entries as stored.
 * @param after - The entries as they will be saved.
 * @returns Every entry of each side, marked when the other side does not have it.
 */
export function listPieces(before: string[], after: string[]): { before: Piece[]; after: Piece[] } {
  return {
    before: before.map((text) => ({ text, changed: !after.includes(text) })),
    after: after.map((text) => ({ text, changed: !before.includes(text) })),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const yesNo = (value: 0 | 1 | null) => (value === 1 ? 'Yes' : value === 0 ? 'No' : 'Not answered');
const dollars = (value: number | null) => (value === null ? '' : `$${value}`);
const plain = (value: unknown) => (value === null || value === undefined ? '' : String(value));
/* A stored '4.0' is the 4 hour choice: a choice matches by its text, or by its number. */
const choice = (options: { value: string | number; label: string }[], value: string | number | null) => {
  if (value === null || value === '') return '';
  const found = options.find((o) => String(o.value) === String(value)) ?? options.find((o) => Number.isFinite(Number(value)) && Number(o.value) === Number(value));
  return found ? found.label : String(value);
};
const names = (options: { value: number; label: string }[], ids: number[]) => ids.map((id) => options.find((o) => o.value === id)?.label ?? `Choice ${id}`);
const rules = (list: string[]) => list.map((rule) => rule.trim()).filter(Boolean);
const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

const ADDRESS: Key[] = ['address', 'flatNumber', 'streetNumber', 'streetName', 'streetType', 'country', 'addresstype'];
const addressParts = (f: SpaceForm) => [f.flatNumber, f.streetNumber, f.streetName, f.streetType, f.country].map((part) => String(part ?? '').trim()).filter(Boolean).join(' ');

/**
 * Describes the photos of the form against the stored ones.
 *
 * @param stored - The photos the space has.
 * @param next - The photos as they will be saved.
 * @returns The two counts, the new one followed by what happened.
 */
function photoWords(stored: SpaceForm['photos'], next: SpaceForm['photos']): [string, string] {
  const before = stored.map((p) => p.main);
  const after = next.map((p) => p.main);
  const added = after.filter((src) => !before.includes(src)).length;
  const removed = before.filter((src) => !after.includes(src)).length;
  const notes = [];
  if (added) notes.push(`${added} added`);
  if (removed) notes.push(`${removed} removed`);
  if (after.length && before.length && after[0] !== before[0]) notes.push('new cover photo');
  else if (!added && !removed) notes.push('new order');
  return [plural(before.length, 'photo'), [plural(after.length, 'photo'), ...notes].join(' · ')];
}

/**
 * Lists what the space form would change, in the form's order and under the form's labels.
 *
 * @param stored - The values the space has now (as the edit page loaded them).
 * @param form - The values on the form.
 * @param options - The form's choices, for their labels.
 * @returns Only the fields that differ; empty when nothing would change.
 */
export function spaceChanges(stored: SpaceForm, form: SpaceForm, options: Options): SpaceChange[] {
  const out: SpaceChange[] = [];
  /**
   * Adds a field shown as running text when its two values differ.
   *
   * @param key - The form field.
   * @param label - Its label on the form.
   * @param words - Turns a stored value into words.
   * @param marks - Whether to mark only the differing words (free text) or the whole value.
   * @returns Nothing.
   */
  const value = (key: Key, label: string, words: (f: SpaceForm) => string = (f) => plain(f[key]), marks = false) => {
    const a = words(stored);
    const b = words(form);
    if (a === b) return;
    out.push({ key, label, fields: [key], ...(marks ? textPieces(a, b) : { before: whole(a), after: whole(b) }) });
  };
  const text = (key: Key, label: string) => value(key, label, (f) => plain(f[key]).trim(), true);
  /**
   * Adds a tick list when its chosen entries differ, whatever their order.
   *
   * @param key - The form field.
   * @param label - Its legend on the form.
   * @param entries - Names the chosen entries.
   * @returns Nothing.
   */
  const ticks = (key: Key, label: string, entries: (f: SpaceForm) => string[]) => {
    const a = entries(stored);
    const b = entries(form);
    if (sameSet(a, b)) return;
    out.push({ key, label, fields: [key], list: true, ...listPieces(a, b) });
  };

  text('name', 'Space name');
  text('shortdesc', 'Short description');
  text('longdesc', 'Long description');
  if (ADDRESS.some((key) => plain(stored[key]) !== plain(form[key]))) {
    /* The parts change with the address; when only a part differs the parts are what is shown. */
    const shown = stored.address.trim() === form.address.trim() ? ([addressParts(stored), addressParts(form)] as const) : ([stored.address.trim(), form.address.trim()] as const);
    out.push({ key: 'address', label: 'Address', fields: ADDRESS, ...textPieces(shown[0], shown[1]) });
  }
  text('suburb', 'Suburb');
  value('state', 'State');
  value('postcode', 'Postcode', (f) => f.postcode.trim());
  value('latitude', 'Latitude');
  value('longitude', 'Longitude');
  value('spacesize', 'Size');
  value('spacesizeunit', 'Size unit', (f) => choice(options.spacesizeunit, f.spacesizeunit));
  value('fencing', 'Fencing');
  value('fencingtype', 'Fence type');
  value('fencingheight', 'Fence height', (f) => choice(options.fenceheight, f.fencingheight));
  text('escape_proof', 'Fencing comment');
  ticks('dog_size', 'Dog sizes welcome', (f) => names(options.dog_size, f.dog_size));
  ticks('activities', 'Activities', (f) => names(options.activities, f.activities));
  ticks('amenities', 'Amenities', (f) => names(options.amenities, f.amenities));
  ticks('thingstoconsider', 'Things to consider', (f) => names(options.thingstoconsider, f.thingstoconsider));
  value('propertyotherpets', 'Other pets on the property', (f) => yesNo(f.propertyotherpets));
  value('propertyotherpetsvisibility', 'Pets visible to visitors', (f) => yesNo(f.propertyotherpetsvisibility));
  text('propertyotherpetsdetails', 'Pet details');
  value('propertypeople', 'People on the property', (f) => yesNo(f.propertypeople));
  value('propertypeoplevisibility', 'People visible to visitors', (f) => yesNo(f.propertypeoplevisibility));
  text('propertypeopledetails', 'People details');
  value('suranimals', 'Animals around the property', (f) => yesNo(f.suranimals));
  text('suranimalsdetails', 'Surrounding animals details');
  value('surpeople', 'People around the property', (f) => yesNo(f.surpeople));
  text('surpeopledetails', 'Surrounding people details');
  value('hourrate', 'Price per hour', (f) => dollars(f.hourrate));
  value('additional_price', 'Price per extra dog', (f) => dollars(f.additional_price));
  value('maxdogs', 'Max dogs per booking');
  value('timeperbooking', 'Max time per booking', (f) => choice(options.timeperbooking, f.timeperbooking));
  value('gap_between_bookings', 'Time between two bookings', (f) => choice(options.gap_between_bookings, f.gap_between_bookings));
  value('contactlessentry', 'Contactless entry', (f) => yesNo(f.contactlessentry));
  value('host_notification', 'Host wants notice before a booking', (f) => yesNo(f.host_notification));
  value('advance_booking_hours', 'Book at least (hours ahead)');
  text('accessinstructions', 'Access instructions');
  text('booking_instruction', 'Booking instructions');
  /* Rules keep their order on the page, but only an added or removed rule is a change worth marking. */
  if (rules(stored.space_rules).join('\u0000') !== rules(form.space_rules).join('\u0000')) {
    out.push({ key: 'space_rules', label: 'Space rules', fields: ['space_rules'], list: true, ...listPieces(rules(stored.space_rules), rules(form.space_rules)) });
  }
  if (stored.photos.map((p) => p.main).join('\u0000') !== form.photos.map((p) => p.main).join('\u0000')) {
    const [a, b] = photoWords(stored.photos, form.photos);
    out.push({ key: 'photos', label: 'Photos', fields: ['photos'], before: whole(a), after: whole(b) });
  }
  return out;
}

export const CALENDAR_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type CalendarDay = (typeof CALENDAR_DAYS)[number];
export interface CalendarWindow {
  from: string;
  to: string;
}
export type CalendarWeekForm = Record<CalendarDay, CalendarWindow[]>;

/** What Revert does for a calendar change. */
export type CalendarRevert = { kind: 'day'; day: CalendarDay } | { kind: 'firstDate' } | { kind: 'added'; index: number } | { kind: 'removed'; index: number };
export interface CalendarChange extends ReviewChange {
  revert: CalendarRevert;
}

/* "07:00 am" and "7:00 AM" are the same time (as the editor reads them). */
export const tidyTime = (label: string) =>
  String(label ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/^0(?=\d)/, '')
    .replace(/(\d)(AM|PM)$/, '$1 $2');

/**
 * Reads the stored opening hours as the editor's week.
 *
 * @param hours - The stored start and end times by day.
 * @returns Each day's openings.
 */
export function weekOf(hours: CalendarEditor['working_hours']): CalendarWeekForm {
  return Object.fromEntries(
    CALENDAR_DAYS.map((day) => {
      const ends = hours.end_time?.[day] ?? [];
      return [day, (hours.start_time?.[day] ?? []).map((from, i) => ({ from: tidyTime(from), to: tidyTime(ends[i] ?? '') }))];
    }),
  ) as CalendarWeekForm;
}

const openings = (windows: CalendarWindow[]) => (windows.length ? windows.map((w) => `${w.from} to ${w.to}`).join(', ') : 'Closed');
const weekday = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1)).getUTCDay()] ?? '';
};

/**
 * Says a blocked date in words.
 *
 * @param entry - The block as the app stores it.
 * @returns Its day or days, then the hours it covers.
 */
export function blockWords(entry: CalendarEntry): string {
  const range = Number(entry.issingleday) === 0 && entry.start_date && entry.end_date && entry.end_date !== entry.start_date;
  const days = String(entry.allday) === '2' ? `Every ${weekday(entry.specialdate)} from ${formatDay(entry.specialdate)}` : range ? `${formatDay(entry.start_date)} to ${formatDay(entry.end_date)}` : formatDay(entry.specialdate);
  const hours = Number(entry.mark_as_close) === 1 || !entry.start_time || !entry.end_time ? 'whole day' : `${tidyTime(entry.start_time)} to ${tidyTime(entry.end_time)}`;
  return `${days} · ${hours}`;
}

/**
 * Lists what the calendar editor would change.
 *
 * @param stored - The calendar as the editor loaded it.
 * @param form - The week, first bookable date, kept blocks and new blocks on the editor.
 * @returns One change per day that differs, the first bookable date, each new block and each removed block.
 */
export function calendarChanges(
  stored: CalendarEditor,
  form: { week: CalendarWeekForm; firstDate: string; blocks: CalendarEditor['blocks']; added: CalendarEntry[] },
): CalendarChange[] {
  const out: CalendarChange[] = [];
  const before = weekOf(stored.working_hours);
  for (const day of CALENDAR_DAYS) {
    const a = openings(before[day]);
    const b = openings(form.week[day]);
    if (a !== b) out.push({ key: `day:${day}`, label: day, before: whole(a), after: whole(b), revert: { kind: 'day', day } });
  }
  const firstBefore = stored.first_available_date ?? '';
  if (firstBefore !== form.firstDate) {
    out.push({ key: 'firstDate', label: 'First available date', before: whole(firstBefore ? formatDay(firstBefore) : ''), after: whole(form.firstDate ? formatDay(form.firstDate) : ''), revert: { kind: 'firstDate' } });
  }
  form.added.forEach((entry, index) => out.push({ key: `added:${index}`, label: 'Blocked date added', before: [], after: whole(blockWords(entry)), revert: { kind: 'added', index } }));
  const kept = new Set(form.blocks.map((block) => block.index));
  for (const block of stored.blocks) {
    if (!kept.has(block.index)) out.push({ key: `removed:${block.index}`, label: 'Blocked date removed', before: whole(blockWords(block.entry)), after: [], revert: { kind: 'removed', index: block.index } });
  }
  return out;
}
