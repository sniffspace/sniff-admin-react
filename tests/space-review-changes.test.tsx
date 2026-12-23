import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewChangesDialog } from '@/modules/spaces/ReviewChangesDialog';
import { calendarChanges, listPieces, spaceChanges, textPieces } from '@/modules/spaces/reviewChanges';
import type { CalendarEditor, SpaceEditData, SpaceForm } from '@/modules/spaces/api';

const photo = (n: number) => ({ main: `https://cdn.example/p${n}_main.jpg`, thumb: `https://cdn.example/p${n}_thumb.jpg` });
const STORED: SpaceForm = {
  name: 'Big Yard', shortdesc: 'Fenced paddock', longdesc: 'Lots of room to run and a shady tree by the gate.', address: '1 Big St', flatNumber: '', streetNumber: '1', streetName: 'Big',
  streetType: 'St', country: 'Australia', addresstype: 'default', suburb: 'Perth', state: 'WA', postcode: '6000', latitude: -31.95, longitude: 115.86,
  spacesize: 2, spacesizeunit: '2', fencing: 'Fully Fenced', fencingtype: 'Wire', fencingheight: 4, escape_proof: '', dog_size: [1, 3], activities: [38], amenities: [], thingstoconsider: [50],
  space_rules: ['No smoking'], propertyotherpets: 0, propertyotherpetsvisibility: null, propertyotherpetsdetails: '', propertypeople: 0, propertypeoplevisibility: 0, propertypeopledetails: '',
  suranimals: 0, suranimalsdetails: '', surpeople: 0, surpeopledetails: '', contactlessentry: 1, accessinstructions: 'Gate code at the box', booking_instruction: '', hourrate: 15,
  additional_price: 5, maxdogs: 4, timeperbooking: '4.0', gap_between_bookings: null, advance_booking_hours: null, host_notification: null, photos: [1, 2, 3, 4, 5, 6].map(photo),
};
const OPTIONS: SpaceEditData['options'] = {
  activities: [{ value: 38, label: 'Chase' }, { value: 39, label: 'Fetch' }], amenities: [{ value: 44, label: 'Pet shower' }], thingstoconsider: [{ value: 50, label: 'Pick up rubbish' }],
  fencing: ['Fully Fenced', 'Partially Fenced', 'No Fence'], fencingtype: ['Colorbond', 'Wooden', 'Rural', 'Wire'], streetTypes: ['St', 'Rd'], fenceheight: [3, 4, 5, 6, 7].map((h) => ({ value: h, label: `${h} feet` })),
  spacesizeunit: [{ value: '1', label: 'Square metre(s)' }, { value: '2', label: 'Acre(s)' }, { value: '3', label: 'Hectare(s)' }],
  dog_size: [{ value: 1, label: 'Small (2-7kg)' }, { value: 2, label: 'Medium (7-12kg)' }, { value: 3, label: 'Intermediate (12-27kg)' }],
  timeperbooking: [{ value: '0.5', label: '30 min' }, { value: '1', label: '1 hour' }, { value: '4', label: '4 hours' }], gap_between_bookings: [{ value: 15, label: '15 min' }, { value: 30, label: '30 min' }],
  state: ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'],
};
const words = (pieces: { text: string }[]) => pieces.map((p) => p.text).join('');
const marked = (pieces: { text: string; changed: boolean }[]) => pieces.filter((p) => p.changed).map((p) => p.text.trim());

describe('Review changes: what counts as a change', () => {
  it('an untouched form has nothing to review', () => {
    expect(spaceChanges(STORED, structuredClone(STORED), OPTIONS)).toEqual([]);
  });

  it('lists only the fields that changed, in the form’s order, under the form’s own labels', () => {
    const next = { ...structuredClone(STORED), hourrate: 20, name: 'Big Yard West', contactlessentry: 0 as const };
    const found = spaceChanges(STORED, next, OPTIONS);
    expect(found.map((c) => c.label)).toEqual(['Space name', 'Price per hour', 'Contactless entry']);
    expect(found.map((c) => c.fields)).toEqual([['name'], ['hourrate'], ['contactlessentry']]);
  });

  it('shows stored codes in words: Yes / No, dollars, the choice’s label', () => {
    const next = { ...structuredClone(STORED), hourrate: 20, contactlessentry: 0 as const, spacesizeunit: '3', fencingheight: 6, timeperbooking: '1', host_notification: 1 as const, gap_between_bookings: 30 };
    const by = Object.fromEntries(spaceChanges(STORED, next, OPTIONS).map((c) => [c.label, [words(c.before), words(c.after)]]));
    expect(by['Price per hour']).toEqual(['$15', '$20']);
    expect(by['Contactless entry']).toEqual(['Yes', 'No']);
    expect(by['Size unit']).toEqual(['Acre(s)', 'Hectare(s)']);
    expect(by['Fence height']).toEqual(['4 feet', '6 feet']);
    /* '4.0' is the stored spelling of the 4 hour choice. */
    expect(by['Max time per booking']).toEqual(['4 hours', '1 hour']);
    expect(by['Host wants notice before a booking']).toEqual(['Not answered', 'Yes']);
    expect(by['Time between two bookings']).toEqual(['', '30 min']);
  });

  it('a tick list names its choices and marks only the ones added or removed', () => {
    const next = { ...structuredClone(STORED), dog_size: [3, 2], activities: [38, 39] };
    const [sizes, activities] = spaceChanges(STORED, next, OPTIONS);
    expect(sizes!.label).toBe('Dog sizes welcome');
    expect(sizes!.list).toBe(true);
    expect(marked(sizes!.before)).toEqual(['Small (2-7kg)']);
    expect(marked(sizes!.after)).toEqual(['Medium (7-12kg)']);
    expect(marked(activities!.before)).toEqual([]);
    expect(marked(activities!.after)).toEqual(['Fetch']);
  });

  it('ticks in another order are not a change', () => {
    expect(spaceChanges(STORED, { ...structuredClone(STORED), dog_size: [3, 1] }, OPTIONS)).toEqual([]);
  });

  it('long text keeps both versions whole and marks only the words that differ', () => {
    const next = { ...structuredClone(STORED), longdesc: 'Lots of room to run and a big shady gum tree by the gate.' };
    const [change] = spaceChanges(STORED, next, OPTIONS);
    expect(words(change!.before)).toBe(STORED.longdesc);
    expect(words(change!.after)).toBe(next.longdesc);
    expect(marked(change!.before)).toEqual(['shady']);
    expect(marked(change!.after)).toEqual(['big shady gum']);
  });

  it('two edits in one long text are marked on their own, and the words between them stay plain', () => {
    const before = 'Lots of room and a shady tree. Water bowls are by the shed and the grass is cut every week.';
    const after = 'Lots of room and two old gum trees. Water bowls are by the shed and the grass is cut every week. Towels are by the tap.';
    const pieces = textPieces(before, after);
    expect(words(pieces.before)).toBe(before);
    expect(words(pieces.after)).toBe(after);
    expect(marked(pieces.before)).toEqual(['a shady tree.']);
    expect(marked(pieces.after)).toEqual(['two old gum trees.', 'Towels are by the tap.']);
  });

  it('a mark covers its words only, never the space or the line break beside them', () => {
    const pieces = textPieces('One two three\nfour five six', 'One 2 three\nfour five 6');
    expect(pieces.after).toEqual([
      { text: 'One ', changed: false },
      { text: '2', changed: true },
      { text: ' three\nfour five ', changed: false },
      { text: '6', changed: true },
    ]);
  });

  it('a very long rewrite is still answered at once, as one change', () => {
    const text = (word: string) => Array.from({ length: 2400 }, (_, i) => `${word}${i}`).join(' ');
    const started = performance.now();
    const pieces = textPieces(text('a'), text('b'));
    expect(performance.now() - started).toBeLessThan(500);
    expect(pieces.before).toHaveLength(1);
    expect(pieces.after).toEqual([{ text: text('b'), changed: true }]);
  });

  it('photos are counted, with what was added, removed, re-ordered or made the cover', () => {
    const p = STORED.photos;
    const text = (photos: SpaceForm['photos']) => {
      const [change] = spaceChanges(STORED, { ...structuredClone(STORED), photos }, OPTIONS);
      return [words(change!.before), words(change!.after)];
    };
    expect(text([...p, photo(7)])).toEqual(['6 photos', '7 photos · 1 added']);
    expect(text(p.slice(0, 5))).toEqual(['6 photos', '5 photos · 1 removed']);
    expect(text([p[1]!, p[0]!, ...p.slice(2)])).toEqual(['6 photos', '6 photos · new cover photo']);
    expect(text([p[0]!, p[2]!, p[1]!, ...p.slice(3)])).toEqual(['6 photos', '6 photos · new order']);
    expect(text([p[1]!, ...p.slice(2), photo(9)])).toEqual(['6 photos', '6 photos · 1 added · 1 removed · new cover photo']);
  });

  it('a new address is one change that puts every address part back together', () => {
    const next = { ...structuredClone(STORED), address: '9 New Rd', streetNumber: '9', streetName: 'New', streetType: 'Rd' };
    const [change, ...rest] = spaceChanges(STORED, next, OPTIONS);
    expect(rest).toEqual([]);
    expect(change!.label).toBe('Address');
    expect([words(change!.before), words(change!.after)]).toEqual(['1 Big St', '9 New Rd']);
    expect(change!.fields).toEqual(['address', 'flatNumber', 'streetNumber', 'streetName', 'streetType', 'country', 'addresstype']);
  });

  it('space rules: blank lines are ignored, an added rule is marked', () => {
    const next = { ...structuredClone(STORED), space_rules: ['No smoking', '', 'Dogs on lead at the gate'] };
    const [change] = spaceChanges(STORED, next, OPTIONS);
    expect(change!.label).toBe('Space rules');
    expect(marked(change!.after)).toEqual(['Dogs on lead at the gate']);
    expect(spaceChanges(STORED, { ...structuredClone(STORED), space_rules: ['No smoking', ' '] }, OPTIONS)).toEqual([]);
  });

  it('text: an emptied value has no words, a filled one is all new', () => {
    expect(textPieces('', 'Hello there')).toEqual({ before: [], after: [{ text: 'Hello there', changed: true }] });
    expect(textPieces('Same', 'Same')).toEqual({ before: [{ text: 'Same', changed: false }], after: [{ text: 'Same', changed: false }] });
    expect(listPieces(['A', 'B'], ['B', 'C'])).toEqual({ before: [{ text: 'A', changed: true }, { text: 'B', changed: false }], after: [{ text: 'B', changed: false }, { text: 'C', changed: true }] });
  });
});

const EDITOR: CalendarEditor = {
  working_hours: {
    start_time: { Monday: ['9:00 AM'], Tuesday: ['9:00 AM'], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] },
    end_time: { Monday: ['5:00 PM'], Tuesday: ['5:00 PM'], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [] },
  },
  first_available_date: '2027-01-04',
  blocks: [
    { index: 0, from_old_site: false, entry: { specialdate: '2027-01-26', allday: '1', mark_as_close: 1, issingleday: 1 } },
    { index: 1, from_old_site: true, entry: { specialdate: '2027-02-05', allday: '2', mark_as_close: 0, issingleday: 1, start_time: '9:00 AM', end_time: '11:00 AM' } },
  ],
};
const week = (over: Record<string, { from: string; to: string }[]> = {}) => ({
  Monday: [{ from: '9:00 AM', to: '5:00 PM' }], Tuesday: [{ from: '9:00 AM', to: '5:00 PM' }], Wednesday: [], Thursday: [], Friday: [], Saturday: [], Sunday: [], ...over,
});

describe('Review changes: the calendar', () => {
  it('an untouched calendar has nothing to review', () => {
    expect(calendarChanges(EDITOR, { week: week(), firstDate: '2027-01-04', blocks: EDITOR.blocks, added: [] })).toEqual([]);
  });

  it('a changed day shows its openings before and after; a day switched off reads Closed', () => {
    const found = calendarChanges(EDITOR, { week: week({ Monday: [{ from: '8:00 AM', to: '12:00 PM' }, { from: '1:00 PM', to: '5:00 PM' }], Tuesday: [], Friday: [{ from: '10:00 AM', to: '2:00 PM' }] }), firstDate: '2027-01-04', blocks: EDITOR.blocks, added: [] });
    expect(found.map((c) => [c.label, words(c.before), words(c.after), c.revert])).toEqual([
      ['Monday', '9:00 AM to 5:00 PM', '8:00 AM to 12:00 PM, 1:00 PM to 5:00 PM', { kind: 'day', day: 'Monday' }],
      ['Tuesday', '9:00 AM to 5:00 PM', 'Closed', { kind: 'day', day: 'Tuesday' }],
      ['Friday', 'Closed', '10:00 AM to 2:00 PM', { kind: 'day', day: 'Friday' }],
    ]);
  });

  it('the first bookable date, a new block and a removed block are each one change', () => {
    const found = calendarChanges(EDITOR, {
      week: week(), firstDate: '2027-02-01', blocks: EDITOR.blocks.slice(0, 1),
      added: [{ specialdate: '2027-03-10', start_date: '2027-03-10', end_date: '2027-03-12', allday: '1', mark_as_close: 0, issingleday: 0, start_time: '9:00 AM', end_time: '1:00 PM' }],
    });
    expect(found.map((c) => [c.label, words(c.before), words(c.after), c.revert])).toEqual([
      ['First available date', '04/01/2027', '01/02/2027', { kind: 'firstDate' }],
      ['Blocked date added', '', '10/03/2027 to 12/03/2027 · 9:00 AM to 1:00 PM', { kind: 'added', index: 0 }],
      ['Blocked date removed', 'Every Friday from 05/02/2027 · 9:00 AM to 11:00 AM', '', { kind: 'removed', index: 1 }],
    ]);
  });
});

describe('Review changes: the popup', () => {
  const changes = [
    { key: 'name', label: 'Space name', before: [{ text: 'Big Yard', changed: false }], after: [{ text: 'Big Yard', changed: false }, { text: ' West', changed: true }] },
    { key: 'dog_size', label: 'Dog sizes welcome', list: true, before: [{ text: 'Small', changed: true }, { text: 'Large', changed: false }], after: [{ text: 'Large', changed: false }] },
    { key: 'escape_proof', label: 'Fencing comment', before: [], after: [{ text: 'Checked weekly', changed: true }] },
  ];
  const open = (over: Partial<Parameters<typeof ReviewChangesDialog>[0]> = {}) => {
    const props = { open: true, changes, busy: false, onConfirm: vi.fn(), onClose: vi.fn(), onRevert: vi.fn(), ...over };
    render(<ReviewChangesDialog {...props} />);
    return props;
  };

  it('names how many changes there are and lays them out as one table: Field, Before and After across the top, each field down the side', () => {
    open();
    const dialog = screen.getByRole('dialog', { name: 'Review changes' });
    expect(within(dialog).getByText('3 changes to save. Check them, then save.')).toBeInTheDocument();
    const table = within(dialog).getByRole('table', { name: 'Changes to save' });
    /* The three headings sit across the top once, not once per change. */
    expect(within(table).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Field', 'Before', 'After', 'Revert']);
    expect(within(dialog).getAllByText('Before')).toHaveLength(1);
    expect(within(dialog).getAllByText('After')).toHaveLength(1);
    expect(within(table).getAllByRole('rowheader').map((th) => th.textContent)).toEqual(['Space name', 'Dog sizes welcome', 'Fencing comment']);
    /* A field name is its row's heading cell, which may not hold a heading element. */
    expect(table.querySelector('h1, h2, h3, h4, h5, h6')).toBeNull();
    const cells = (label: string) => within(within(table).getByRole('rowheader', { name: label }).closest('tr')!).getAllByRole('cell');
    const [before, after] = cells('Space name');
    expect(before).toHaveTextContent(/^Big Yard$/);
    expect(after).toHaveTextContent(/^Big Yard West$/);
    /* The added words are an insertion, so a screen reader says so and the colour is not the only cue. */
    expect(after!.querySelector('ins')).toHaveTextContent('West');
    expect(before!.querySelector('del, ins')).toBeNull();
    const [sizesBefore, sizesAfter] = cells('Dog sizes welcome');
    expect(sizesBefore!.querySelector('del')).toHaveTextContent('Small');
    expect(within(sizesBefore!).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Small', 'Large']);
    expect(within(sizesAfter!).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Large']);
    /* A side with nothing in it says so. */
    expect(cells('Fencing comment')[0]).toHaveTextContent(/^Empty$/);
  });

  it('each Revert sits at the end of its own row', () => {
    open();
    const table = screen.getByRole('table', { name: 'Changes to save' });
    const row = within(table).getByRole('rowheader', { name: 'Dog sizes welcome' }).closest('tr')!;
    expect(within(row).getByRole('button', { name: 'Revert Dog sizes welcome' })).toBeInTheDocument();
    expect(within(row).getAllByRole('button')).toHaveLength(1);
    expect(within(row).getAllByRole('cell').at(-1)).toContainElement(within(row).getByRole('button'));
  });

  it('one change reads in the singular', () => {
    open({ changes: changes.slice(0, 1) });
    expect(screen.getByText('1 change to save. Check it, then save.')).toBeInTheDocument();
  });

  it('Revert puts one change back, Keep editing closes, Save changes saves', async () => {
    const props = open();
    await userEvent.click(screen.getByRole('button', { name: 'Revert Space name' }));
    expect(props.onRevert).toHaveBeenCalledWith(changes[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('while the save runs nothing can be pressed twice or reverted', async () => {
    const props = open({ busy: true });
    expect(screen.getByRole('button', { name: 'Revert Space name' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Save changes/ }));
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('a change that cannot be put back from here has no Revert', () => {
    open({ changes: [{ ...changes[0]!, revertable: false }, changes[1]!] });
    expect(screen.queryByRole('button', { name: 'Revert Space name' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Revert Dog sizes welcome' })).toBeInTheDocument();
    /* Its row keeps the same number of cells as the others, so the columns stay in line. */
    const rows = within(screen.getByRole('table', { name: 'Changes to save' })).getAllByRole('row');
    expect(rows.map((tr) => tr.children.length)).toEqual([4, 4, 4]);
  });

  it('with nothing that can be put back, the table has no Revert column at all', () => {
    open({ changes: [{ ...changes[0]!, revertable: false }] });
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Field', 'Before', 'After']);
    expect(within(screen.getByRole('table', { name: 'Changes to save' })).getAllByRole('row').map((tr) => tr.children.length)).toEqual([3, 3]);
  });

  it('closed, it draws nothing', () => {
    open({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
