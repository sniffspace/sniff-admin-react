import { DateInput } from '@/components/common/DateInput';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Pencil, Plus, Repeat, Save, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Field, inputClassName, selectClassName } from '@/components/ui';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { Pagination } from '@/components/common/Pagination';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { CalendarEntry, SpaceCalendar as Calendar, WorkingHours } from './api';
import { SpaceBookingsCard } from './SpaceBookingsCard';
import { MonthView, WeekTimeline } from './CalendarViews';
import styles from './SpaceEdit.module.css';
import cal from './SpaceCalendar.module.css';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
type Day = (typeof DAYS)[number];
/* Every half hour, written the way the app writes it ("7:00 AM", no leading zero). */
const TIMES = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${i % 2 ? '30' : '00'} ${h < 12 ? 'AM' : 'PM'}`;
});
/* "07:00 am" and "7:00 AM" are the same time; the editor shows the app's form. */
const tidy = (label: string) =>
  String(label ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/^0(?=\d)/, '')
    .replace(/(\d)(AM|PM)$/, '$1 $2');
const minutes = (label: string) => {
  const m = tidy(label).match(/^(\d{1,2}):(\d{2}) (AM|PM)$/);
  if (!m) return null;
  return ((Number(m[1]) % 12) + (m[3] === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};

type Window = { from: string; to: string };
/* A new opening starts where the day's last one ends (2 hours long, never past 11:30 PM). */
const nextWindow = (windows: Window[]): Window => {
  const lastEnd = windows.reduce((m, w) => Math.max(m, minutes(w.to) ?? 0), 0);
  const start = Math.min(lastEnd + 30, 22 * 60 + 30);
  const end = Math.min(start + 120, 23 * 60 + 30);
  return { from: TIMES[start / 30] ?? '9:00 AM', to: TIMES[end / 30] ?? '5:00 PM' };
};
type Week = Record<Day, Window[]>;

const weekFrom = (wh: WorkingHours): Week =>
  Object.fromEntries(
    DAYS.map((d) => {
      const starts = wh.start_time?.[d] ?? [];
      const ends = wh.end_time?.[d] ?? [];
      return [d, starts.map((s, i) => ({ from: tidy(s), to: tidy(ends[i] ?? '') }))];
    }),
  ) as Week;
const hoursFrom = (week: Week, stored: WorkingHours): WorkingHours => {
  /* An unchanged day is sent exactly as stored (the app compares days in one canonical form anyway). */
  const before = weekFrom(stored);
  const start_time: Record<string, string[]> = {};
  const end_time: Record<string, string[]> = {};
  for (const d of DAYS) {
    const same = JSON.stringify(week[d]) === JSON.stringify(before[d]);
    start_time[d] = same ? (stored.start_time?.[d] ?? []) : week[d].map((w) => w.from);
    end_time[d] = same ? (stored.end_time?.[d] ?? []) : week[d].map((w) => w.to);
  }
  return { start_time, end_time };
};

/* Which days a block covers: its first and last day ('YYYY-MM-DD'); a repeating block runs on for ever. */
const spanOf = (e: CalendarEntry) => {
  const first = String(e.start_date || e.specialdate || '').slice(0, 10);
  const last = Number(e.issingleday) === 0 && e.end_date ? String(e.end_date).slice(0, 10) : String(e.specialdate || first).slice(0, 10);
  return { first, last: String(e.allday) === '2' ? '9999-12-31' : last };
};
type BlockWhen = 'upcoming' | 'past' | 'all';
type BlockKind = 'all' | 'closed' | 'hours' | 'repeat' | 'old_site';
const BLOCK_KINDS: { value: BlockKind; label: string }[] = [
  { value: 'all', label: 'Every kind' },
  { value: 'closed', label: 'Whole day' },
  { value: 'hours', label: 'Some hours' },
  { value: 'repeat', label: 'Repeats weekly' },
  { value: 'old_site', label: 'From the old site' },
];

/* Total open hours in a week (an opening past midnight counts to the next day). */
const weeklyHours = (week: Week) => {
  let mins = 0;
  for (const d of DAYS)
    for (const w of week[d]) {
      const a = minutes(w.from);
      const b = minutes(w.to);
      if (a !== null && b !== null) mins += b > a ? b - a : 1440 - a + b;
    }
  return mins % 60 ? (mins / 60).toFixed(1) : String(mins / 60);
};

/** What a block means, in words. */
const describe = (e: CalendarEntry) => {
  const range = Number(e.issingleday) === 0 && e.start_date && e.end_date && e.end_date !== e.start_date;
  const when = range ? `${formatDay(e.start_date!)} to ${formatDay(e.end_date!)}` : formatDay(String(e.specialdate).slice(0, 10));
  const closed = Number(e.mark_as_close) === 1 || (!e.start_time && !e.end_time);
  const hours = closed ? 'Closed all day' : `${tidy(e.start_time ?? '')} – ${tidy(e.end_time ?? '')} blocked`;
  const weekday = new Date(`${String(e.specialdate).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', timeZone: 'UTC' });
  return { when, hours, repeat: String(e.allday) === '2' ? `Every ${weekday} from then on` : null };
};

/** A space's opening hours and blocked dates, edited through the app's own rules. */
export function SpaceCalendar({ spaceId, canEdit }: { spaceId: number; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const data = useQuery({ queryKey: spaceKeys.calendar(spaceId), queryFn: ({ signal }) => spacesApi.calendar(spaceId, signal) });
  const [editing, setEditing] = useState(false);
  const [week, setWeek] = useState<Week | null>(null);
  const [firstDate, setFirstDate] = useState('');
  const [blocks, setBlocks] = useState<Calendar['blocks']>([]);
  const [added, setAdded] = useState<CalendarEntry[]>([]);
  const [removedOld, setRemovedOld] = useState<string[]>([]);
  const [draft, setDraft] = useState<{ range: { from?: string; to?: string } | undefined; closed: boolean; from: string; to: string; repeat: boolean }>({ range: undefined, closed: true, from: '9:00 AM', to: '5:00 PM', repeat: false });
  const [error, setError] = useState('');
  /* Filters and pages for the block list (a space holds at most a hundred blocks, all in its one calendar row). */
  const [blockWhen, setBlockWhen] = useState<BlockWhen>('upcoming');
  const [blockKind, setBlockKind] = useState<BlockKind>('all');
  const [blockRange, setBlockRange] = useState<{ from?: string; to?: string } | undefined>(undefined);
  const [blockPage, setBlockPage] = useState(1);
  const [blockPerPage, setBlockPerPage] = useState(10);
  const save = useMutation({ mutationFn: (body: Parameters<typeof spacesApi.saveCalendar>[1]) => spacesApi.saveCalendar(spaceId, body) });

  const c = data.data;
  const stored = useMemo(() => (c ? weekFrom(c.working_hours) : null), [c]);

  if (data.error) return <ErrorState error={data.error} onRetry={() => void data.refetch()} />;
  if (!c || !stored) return <PawLoader layout="section" label="Loading the calendar…" />;

  const start = () => {
    setWeek(structuredClone(stored));
    setFirstDate(c.first_available_date ?? '');
    setBlocks(c.blocks);
    setAdded([]);
    setRemovedOld([]);
    setError('');
    setEditing(true);
  };
  const w = editing && week ? week : stored;
  const setDay = (d: Day, windows: Window[]) => setWeek((x) => (x ? { ...x, [d]: windows } : x));

  const addBlock = () => {
    const from = draft.range?.from;
    if (!from) return setError('Choose the date (or dates) to block.');
    const to = draft.range?.to && draft.range.to !== from ? draft.range.to : undefined;
    if (!draft.closed) {
      const a = minutes(draft.from);
      const b = minutes(draft.to);
      if (a === null || b === null || b <= a) return setError('The blocked hours must end after they start.');
    }
    if (draft.repeat && to) return setError('A repeating block is for one day of the week - choose a single date.');
    const entry: CalendarEntry = {
      order: blocks.length + added.length,
      allday: draft.repeat ? '2' : '1',
      specialdate: from,
      mark_as_close: draft.closed ? 1 : 0,
      issingleday: to ? 0 : 1,
      ...(to ? { start_date: from, end_date: to } : {}),
      ...(draft.closed ? {} : { start_time: draft.from, end_time: draft.to }),
    };
    setAdded((x) => [...x, entry]);
    setDraft((x) => ({ ...x, range: undefined, repeat: false }));
    setError('');
  };

  const submit = async () => {
    if (!week) return;
    for (const d of DAYS) {
      for (const win of week[d]) {
        const a = minutes(win.from);
        const b = minutes(win.to);
        if (a === null || b === null) return setError(`${d}: choose both times for every opening.`);
      }
      const sorted = [...week[d]].map((x) => [minutes(x.from)!, minutes(x.to)!] as const).sort((x, y) => x[0] - y[0]);
      for (let i = 1; i < sorted.length; i += 1) if (sorted[i]![0] < sorted[i - 1]![1]) return setError(`Time slots for ${d} cannot overlap.`);
    }
    setError('');
    try {
      const r = await save.mutateAsync({
        working_hours: hoursFrom(week, c.working_hours),
        special_working_hours: [...blocks.filter((b) => !b.from_old_site).map((b) => b.entry), ...added],
        first_available_date: firstDate || null,
        ...(removedOld.length ? { remove_live_block_dates: removedOld } : {}),
      });
      toast.success(r.created ? 'Calendar created' : 'Calendar saved', 'Guests see the new hours and blocked dates straight away. Nothing is sent to the host.');
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: spaceKeys.all });
    } catch (e) {
      setError(messageOf(e));
      toast.error('The calendar was not saved', messageOf(e));
    }
  };

  type Item = { key: string; entry: CalendarEntry; added: boolean; index: number; fromOldSite: boolean };
  const allItems: Item[] = [
    ...(editing ? blocks : c.blocks).map((b) => ({ key: `s${b.index}`, entry: b.entry, added: false, index: b.index, fromOldSite: b.from_old_site })),
    ...(editing ? added.map((e, i) => ({ key: `a${i}`, entry: e, added: true, index: i, fromOldSite: false })) : []),
  ];
  const items = allItems
    .filter((it) => {
      const { first, last } = spanOf(it.entry);
      if (blockWhen === 'upcoming' && last < c.today) return false;
      if (blockWhen === 'past' && last >= c.today) return false;
      if (blockRange?.from && last < blockRange.from) return false;
      if (blockRange?.to && first > (blockRange.to ?? '')) return false;
      const closed = Number(it.entry.mark_as_close) === 1 || (!it.entry.start_time && !it.entry.end_time);
      if (blockKind === 'closed' && !closed) return false;
      if (blockKind === 'hours' && closed) return false;
      if (blockKind === 'repeat' && String(it.entry.allday) !== '2') return false;
      if (blockKind === 'old_site' && !it.fromOldSite) return false;
      return true;
    })
    .sort((a, b) => (a.added === b.added ? spanOf(a.entry).first.localeCompare(spanOf(b.entry).first) : a.added ? -1 : 1));
  const blockPages = Math.max(1, Math.ceil(items.length / blockPerPage));
  const page = Math.min(blockPage, blockPages);
  const pageItems = items.slice((page - 1) * blockPerPage, page * blockPerPage);
  const filterBlocks = (fn: () => void) => {
    fn();
    setBlockPage(1);
  };

  return (
    <div className={styles.form}>
      {!c.has_row ? (
        <p className={cal.notice} role="status">
          This space has no calendar yet, so guests cannot book it. {canEdit ? 'Set its opening hours below.' : ''}
        </p>
      ) : null}
      {!editing ? (
        <div className={cal.stats}>
          <div>
            <strong>{DAYS.filter((d) => stored[d].length).length}</strong>
            <span>days open a week</span>
          </div>
          <div>
            <strong>{weeklyHours(stored)}</strong>
            <span>hours open a week</span>
          </div>
          <div>
            <strong>{c.blocks.filter((b) => spanOf(b.entry).last >= c.today).length}</strong>
            <span>blocks ahead</span>
          </div>
          <div>
            <strong>{c.first_available_date && c.first_available_date > c.today ? formatDay(c.first_available_date) : 'Now'}</strong>
            <span>bookable from</span>
          </div>
        </div>
      ) : null}
      {!editing ? (
        <Card title="Month at a glance" description="What guests can book on each day, and the bookings already made.">
          <MonthView spaceId={spaceId} week={stored} blocks={c.blocks.map((b) => b.entry)} today={c.today} firstAvailable={c.first_available_date} />
        </Card>
      ) : null}
      <Card
        title="Opening hours"
        description={`Each week. Times are the space’s own (${c.zone ?? 'its state'}).`}
        actions={
          canEdit && !editing ? (
            <Button variant="primary" icon={<Pencil size={16} aria-hidden="true" />} onClick={start}>
              Edit calendar
            </Button>
          ) : undefined
        }
      >
        {editing && week ? (
          <ul className={cal.editWeek}>
            {DAYS.map((d) => (
              <li key={d}>
                <label className={cal.dayToggle}>
                  <input type="checkbox" checked={week[d].length > 0} onChange={(e) => setDay(d, e.target.checked ? [{ from: '9:00 AM', to: '5:00 PM' }] : [])} />
                  <span>{d}</span>
                </label>
                <div className={cal.windows}>
                  {week[d].length === 0 ? <span className={cal.closed}>Closed</span> : null}
                  {week[d].map((win, i) => (
                    <span key={i} className={cal.window}>
                      <select className={selectClassName} aria-label={`${d} opening ${i + 1} from`} value={win.from} onChange={(e) => setDay(d, week[d].map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))}>
                        {(TIMES.includes(win.from) ? TIMES : [win.from, ...TIMES]).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <span aria-hidden="true">–</span>
                      <select className={selectClassName} aria-label={`${d} opening ${i + 1} to`} value={win.to} onChange={(e) => setDay(d, week[d].map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))}>
                        {(TIMES.includes(win.to) ? TIMES : [win.to, ...TIMES]).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <Button size="sm" variant="ghost" icon={<X size={14} aria-hidden="true" />} aria-label={`Remove ${d} opening ${i + 1}`} onClick={() => setDay(d, week[d].filter((_, j) => j !== i))} />
                    </span>
                  ))}
                  {week[d].length > 0 && week[d].length < 6 ? (
                    <Button size="sm" variant="ghost" icon={<Plus size={14} aria-hidden="true" />} onClick={() => setDay(d, [...week[d], nextWindow(week[d])])}>
                      Add hours
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <WeekTimeline week={w} />
        )}
        {editing ? (
          <div className={cal.firstDate}>
            <Field label="First available date (optional)" hint="Guests cannot book before this day.">
              {({ id, describedBy }) => <DateInput id={id} className={inputClassName} value={firstDate} aria-describedby={describedBy} onChange={(e) => setFirstDate(e.target.value)} />}
            </Field>
          </div>
        ) : c.first_available_date ? (
          <p className={cal.muted}>First available date: {formatDay(c.first_available_date)}</p>
        ) : null}
      </Card>

      <Card title={`Blocked dates and hours (${allItems.length})`} description="Days or hours guests cannot book, in the space’s local time. New blocks are listed first.">
        <div className={cal.toolbar}>
          <div className={cal.segmented} role="radiogroup" aria-label="Which blocks">
            {(
              [
                ['upcoming', 'Upcoming'],
                ['past', 'Past'],
                ['all', 'All'],
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={blockWhen === value} className={cal.segment} onClick={() => filterBlocks(() => setBlockWhen(value))}>
                {label}
              </button>
            ))}
          </div>
          <label className={cal.inlineSelect}>
            <span>Kind</span>
            <select className={selectClassName} value={blockKind} onChange={(e) => filterBlocks(() => setBlockKind(e.target.value as BlockKind))}>
              {BLOCK_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <DateRangePicker label="Block dates" emptyText="Any date" ahead={blockWhen !== 'past'} value={blockRange} onChange={(v) => filterBlocks(() => setBlockRange(v))} />
        </div>
        {allItems.length === 0 ? <p className={cal.muted}>Nothing blocked.</p> : items.length === 0 ? <p className={cal.muted}>No blocks match these filters.</p> : null}
        <ul className={cal.blocks}>
          {pageItems.map((it) => {
            const x = describe(it.entry);
            return (
              <li key={it.key} className={it.added ? cal.added : undefined}>
                <span>
                  <strong>{x.when}</strong> · {x.hours}
                  {x.repeat ? (
                    <Badge tone="info">
                      <Repeat size={12} aria-hidden="true" /> {x.repeat}
                    </Badge>
                  ) : null}
                  {it.fromOldSite ? <Badge tone="neutral">From the old site</Badge> : null}
                  {it.added ? <Badge tone="success">New</Badge> : null}
                </span>
                {editing ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} aria-hidden="true" />}
                    aria-label={`Remove the ${it.added ? 'new ' : ''}block on ${x.when}`}
                    onClick={() => {
                      if (it.added) setAdded((list) => list.filter((_, j) => j !== it.index));
                      else {
                        setBlocks((list) => list.filter((y) => y.index !== it.index));
                        if (it.fromOldSite) setRemovedOld((r) => [...r, String(it.entry.specialdate).slice(0, 10)]);
                      }
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
        {items.length > 0 ? (
          <div className={cal.pager}>
            <Pagination page={page} perPage={blockPerPage} total={items.length} totalPages={blockPages} onPage={setBlockPage} onPerPage={(n) => filterBlocks(() => setBlockPerPage(n))} />
          </div>
        ) : null}
        {editing ? (
          <div className={cal.addBlock}>
            <h3>Block a date</h3>
            <div className={cal.addRow}>
              <DateRangePicker label="Date or dates" emptyText="Choose dates" ahead value={draft.range} onChange={(v) => setDraft((x) => ({ ...x, range: v ?? undefined }))} />
              <fieldset className={styles.yesNo}>
                <legend>What to block</legend>
                <label className={`${styles.pill} ${draft.closed ? styles.pillOn : ''}`}>
                  <input type="radio" className="visually-hidden" checked={draft.closed} onChange={() => setDraft((x) => ({ ...x, closed: true }))} />
                  The whole day
                </label>
                <label className={`${styles.pill} ${!draft.closed ? styles.pillOn : ''}`}>
                  <input type="radio" className="visually-hidden" checked={!draft.closed} onChange={() => setDraft((x) => ({ ...x, closed: false }))} />
                  Some hours
                </label>
              </fieldset>
              {!draft.closed ? (
                <span className={cal.window}>
                  <select className={selectClassName} aria-label="Blocked from" value={draft.from} onChange={(e) => setDraft((x) => ({ ...x, from: e.target.value }))}>
                    {TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <span aria-hidden="true">–</span>
                  <select className={selectClassName} aria-label="Blocked to" value={draft.to} onChange={(e) => setDraft((x) => ({ ...x, to: e.target.value }))}>
                    {TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </span>
              ) : null}
              <label className={cal.repeat}>
                <input type="checkbox" checked={draft.repeat} onChange={(e) => setDraft((x) => ({ ...x, repeat: e.target.checked }))} /> Repeat every week
              </label>
              <Button variant="secondary" icon={<CalendarPlus size={16} aria-hidden="true" />} onClick={addBlock}>
                Add block
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <SpaceBookingsCard spaceId={spaceId} />

      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      {editing ? (
        <div className={styles.stickyFooter}>
          <span className="text-muted">Saving changes what guests can book straight away.</span>
          <Button onClick={() => setEditing(false)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={save.isPending} onClick={() => void submit()}>
            Save calendar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
