import { describe, expect, it } from 'vitest';
import { blockProblems, closingMinutes, entryOf, MAX_BLOCKS, weekProblems } from '@/modules/spaces/calendarRules';
import type { BlockDraft } from '@/modules/spaces/calendarRules';
import { CALENDAR_DAYS } from '@/modules/spaces/reviewChanges';
import type { CalendarWeekForm } from '@/modules/spaces/reviewChanges';
import type { CalendarEntry } from '@/modules/spaces/api';

/** A week with every day closed except the ones given. */
const week = (open: Partial<CalendarWeekForm>): CalendarWeekForm => ({ ...(Object.fromEntries(CALENDAR_DAYS.map((d) => [d, []])) as unknown as CalendarWeekForm), ...open });
/** The block form as it opens, with the given fields changed. */
const draft = (patch: Partial<BlockDraft> = {}): BlockDraft => ({ range: { from: '2026-11-20', to: '2026-11-20' }, closed: true, from: '9:00 AM', to: '5:00 PM', repeat: false, ...patch });

describe('calendar rules: opening hours, as the app server reads them', () => {
  it('an opening closes later the same day, at midnight, or up to twelve hours past midnight', () => {
    expect(closingMinutes(7 * 60, 17 * 60 + 30)).toBe(17 * 60 + 30);
    expect(closingMinutes(7 * 60, 0)).toBe(24 * 60); // closes at midnight, however early it opened
    expect(closingMinutes(19 * 60, 7 * 60)).toBe(31 * 60); // exactly twelve hours overnight
    expect(closingMinutes(19 * 60, 7 * 60 + 30)).toBeNull(); // twelve and a half
    expect(closingMinutes(9 * 60, 9 * 60)).toBeNull();
    expect(closingMinutes(0, 0)).toBeNull();
  });

  it('each day gets its own first problem; a sound week has none', () => {
    expect(weekProblems(week({ Monday: [{ from: '7:00 AM', to: '5:30 PM' }, { from: '6:00 PM', to: '12:00 AM' }] }))).toEqual({});
    expect(
      weekProblems(
        week({
          Monday: [{ from: '7:00 AM', to: '6:00 AM' }],
          Tuesday: [{ from: '7:00 AM', to: '5:30 PM' }, { from: '5:00 PM', to: '8:00 PM' }],
          Wednesday: [{ from: '', to: '5:00 PM' }],
          Thursday: [{ from: '9:00 AM', to: '5:00 PM' }],
        }),
      ),
    ).toEqual({
      Monday: 'Monday: an opening must end after it starts.',
      Tuesday: 'Time slots for Tuesday cannot overlap.',
      Wednesday: 'Wednesday: choose both times for every opening.',
    });
  });

  it('openings that only touch do not overlap; one that closes at midnight overlaps anything after it starts', () => {
    expect(weekProblems(week({ Friday: [{ from: '1:00 PM', to: '3:00 PM' }, { from: '9:00 AM', to: '1:00 PM' }] }))).toEqual({});
    expect(weekProblems(week({ Friday: [{ from: '7:00 AM', to: '12:00 AM' }, { from: '1:00 PM', to: '3:00 PM' }] }))).toEqual({ Friday: 'Time slots for Friday cannot overlap.' });
  });
});

describe('calendar rules: the block form', () => {
  const stored: CalendarEntry[] = [
    { order: '0', allday: '1', specialdate: '2026-12-25', start_time: '06:30 AM', end_time: '07:30 AM' },
    { order: 1, allday: '2', specialdate: '2026-11-21', start_time: '7:00 AM', end_time: '4:00 PM', issingleday: 1, mark_as_close: 0 },
    { specialdate: '2027-01-15', start_date: '2027-01-15', end_date: '2027-01-15', mark_as_close: 1, issingleday: 1, allday: '1' },
    { allday: '1', specialdate: '2027-02-01', start_date: '2027-02-01', end_date: '2027-02-03', mark_as_close: 1, issingleday: 0 },
  ];

  it('builds the block exactly as the app stores one', () => {
    expect(entryOf(draft(), 4)).toEqual({ order: 4, allday: '1', specialdate: '2026-11-20', mark_as_close: 1, issingleday: 1 });
    expect(entryOf(draft({ range: { from: '2026-11-20', to: '2026-11-22' }, closed: false, repeat: true }), 0)).toEqual({
      order: 0, allday: '2', specialdate: '2026-11-20', mark_as_close: 0, issingleday: 0, start_date: '2026-11-20', end_date: '2026-11-22', start_time: '9:00 AM', end_time: '5:00 PM',
    });
  });

  it('every problem at once, each named by the control it belongs to', () => {
    expect(blockProblems(draft(), stored, stored.length)).toEqual({});
    expect(blockProblems(draft({ range: undefined, closed: false, to: '9:00 AM' }), stored, 0)).toEqual({
      range: 'Choose the date (or dates) to block.',
      to: 'The blocked hours must end after they start.',
    });
    expect(blockProblems(draft({ closed: false, from: '9:00 AM', to: '9:30 AM' }), stored, 0)).toEqual({});
    /* The whole day is blocked, so the hours left in the form are not read. */
    expect(blockProblems(draft({ closed: true, from: '5:00 PM', to: '9:00 AM' }), stored, 0)).toEqual({});
  });

  it('a repeating block is one day of the week, never a range', () => {
    expect(blockProblems(draft({ repeat: true }), stored, 0)).toEqual({});
    expect(blockProblems(draft({ repeat: true, range: { from: '2026-11-20', to: '2026-11-22' } }), stored, 0)).toEqual({
      range: 'A repeating block is for one day of the week - choose a single date.',
    });
    expect(blockProblems(draft({ range: { from: '2026-11-20', to: '2026-11-22' } }), stored, 0)).toEqual({});
  });

  it('the same block is not listed twice, however the stored one spells its times and dates', () => {
    const twice = { range: 'That block is already on the list.' };
    /* Stored with leading zeros, "06:30 AM". */
    expect(blockProblems(draft({ range: { from: '2026-12-25' }, closed: false, from: '6:30 AM', to: '7:30 AM' }), stored, 0)).toEqual(twice);
    expect(blockProblems(draft({ range: { from: '2026-11-21' }, closed: false, from: '7:00 AM', to: '4:00 PM', repeat: true }), stored, 0)).toEqual(twice);
    /* Stored as a one-day range by the old site. */
    expect(blockProblems(draft({ range: { from: '2027-01-15' } }), stored, 0)).toEqual(twice);
    expect(blockProblems(draft({ range: { from: '2027-02-01', to: '2027-02-03' } }), stored, 0)).toEqual(twice);
    /* Anything that differs is another block: the hours, the repeat, the last day, whole day against some hours. */
    expect(blockProblems(draft({ range: { from: '2026-12-25' }, closed: false, from: '6:30 AM', to: '8:00 AM' }), stored, 0)).toEqual({});
    expect(blockProblems(draft({ range: { from: '2026-11-21' }, closed: false, from: '7:00 AM', to: '4:00 PM' }), stored, 0)).toEqual({});
    expect(blockProblems(draft({ range: { from: '2027-02-01', to: '2027-02-02' } }), stored, 0)).toEqual({});
    expect(blockProblems(draft({ range: { from: '2026-12-25' } }), stored, 0)).toEqual({});
  });

  it(`a calendar holds ${MAX_BLOCKS} blocks: one fewer can take another, a full one cannot`, () => {
    expect(MAX_BLOCKS).toBe(100);
    expect(blockProblems(draft(), [], MAX_BLOCKS - 1)).toEqual({});
    expect(blockProblems(draft(), [], MAX_BLOCKS)).toEqual({ range: 'A calendar holds up to 100 blocked dates. Remove one before adding another.' });
    expect(blockProblems(draft(), [], MAX_BLOCKS + 1)).toEqual({ range: 'A calendar holds up to 100 blocked dates. Remove one before adding another.' });
  });
});
