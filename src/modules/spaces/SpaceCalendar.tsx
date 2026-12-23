import { ScrollArea } from '@/components/common/ScrollArea';
import { DateInput } from '@/components/common/DateInput';
import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, CalendarDays, CalendarOff, CalendarPlus, Clock3, Pencil, Plus, Repeat, Save, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Field, inputClassName, selectClassName, StatCard } from '@/components/ui';
import { DateRangePicker } from '@/components/common/DateRangePicker';
import { Pagination } from '@/components/common/Pagination';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { CalendarEntry, CalendarEditor, WorkingHours } from './api';
import { SpaceBookingsCard } from './SpaceBookingsCard';
import { MonthView, WeekTimeline } from './CalendarViews';
import { ReviewChangesDialog } from './ReviewChangesDialog';
import { CALENDAR_DAYS as DAYS, calendarChanges, weekOf } from './reviewChanges';
import { blockProblems, entryOf, minutes, weekProblems } from './calendarRules';
import type { BlockDraft, BlockProblems, DayProblems } from './calendarRules';
import type { CalendarChange, CalendarDay as Day, CalendarWeekForm as Week, CalendarWindow as Window } from './reviewChanges';
import styles from './SpaceEdit.module.css';
import cal from './SpaceCalendar.module.css';

/* Every half hour, written the way the app writes it ("7:00 AM", no leading zero). */
const TIMES = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${i % 2 ? '30' : '00'} ${h < 12 ? 'AM' : 'PM'}`;
});
/* A new opening starts where the day's last one ends (2 hours long, never past 11:30 PM). */
const nextWindow = (windows: Window[]): Window => {
  const lastEnd = windows.reduce((m, w) => Math.max(m, minutes(w.to) ?? 0), 0);
  const start = Math.min(lastEnd + 30, 22 * 60 + 30);
  const end = Math.min(start + 120, 23 * 60 + 30);
  return { from: TIMES[start / 30] ?? '9:00 AM', to: TIMES[end / 30] ?? '5:00 PM' };
};
const hoursFrom = (week: Week, stored: WorkingHours): WorkingHours => {
  /* An unchanged day is sent exactly as stored (the app compares days in one canonical form anyway). */
  const before = weekOf(stored);
  const start_time: Record<string, string[]> = {};
  const end_time: Record<string, string[]> = {};
  for (const d of DAYS) {
    const same = JSON.stringify(week[d]) === JSON.stringify(before[d]);
    start_time[d] = same ? (stored.start_time?.[d] ?? []) : week[d].map((w) => w.from);
    end_time[d] = same ? (stored.end_time?.[d] ?? []) : week[d].map((w) => w.to);
  }
  return { start_time, end_time };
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

/** A space's opening hours and blocked dates, edited through the app's own rules. */
export function SpaceCalendar({ spaceId, canEdit }: { spaceId: number; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const data = useQuery({ queryKey: spaceKeys.calendar(spaceId), queryFn: ({ signal }) => spacesApi.calendar(spaceId, signal) });
  const [editing, setEditing] = useState(false);
  const [week, setWeek] = useState<Week | null>(null);
  const [firstDate, setFirstDate] = useState('');
  const [blocks, setBlocks] = useState<CalendarEditor['blocks']>([]);
  const [removedIndexes, setRemovedIndexes] = useState<number[]>([]);
  const editor = useMutation({ mutationFn: () => spacesApi.calendarEditor(spaceId) });
  const [added, setAdded] = useState<CalendarEntry[]>([]);
  const [removedOld, setRemovedOld] = useState<{ index: number; date: string }[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const savingRef = useRef(false);
  const [draft, setDraft] = useState<BlockDraft>({ range: undefined, closed: true, from: '9:00 AM', to: '5:00 PM', repeat: false });
  /* The server's own refusal of a save. A mistake found on the screen is shown where it is instead. */
  const [error, setError] = useState('');
  const [dayErrors, setDayErrors] = useState<DayProblems>({});
  const [blockErrors, setBlockErrors] = useState<BlockProblems>({});
  const [problemAt, setProblemAt] = useState<{ where: 'week' | 'block' } | null>(null);
  const weekRef = useRef<HTMLUListElement>(null);
  const blockRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  /* The first control at fault takes focus, which also brings it into view. */
  useEffect(() => {
    if (!problemAt) return;
    const root = problemAt.where === 'week' ? weekRef.current : blockRef.current;
    root?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus();
  }, [problemAt]);
  /* Filters and pages for the block list (a space holds at most a hundred blocks, all in its one calendar row). */
  const [blockWhen, setBlockWhen] = useState<BlockWhen>('upcoming');
  const [blockKind, setBlockKind] = useState<BlockKind>('all');
  const [blockRange, setBlockRange] = useState<{ from?: string; to?: string } | undefined>(undefined);
  const [blockPage, setBlockPage] = useState(1);
  const [blockPerPage, setBlockPerPage] = useState(10);
  const save = useMutation({ mutationFn: (body: Parameters<typeof spacesApi.saveCalendar>[1]) => spacesApi.saveCalendar(spaceId, body) });

  const c = data.data;
  const isDefaultPage = blockPage === 1 && blockPerPage === 10 && blockWhen === 'upcoming' && blockKind === 'all' && !blockRange?.from && !blockRange?.to;
  const preview = editing && (added.length || removedIndexes.length) ? { added, removed_indexes: removedIndexes } : null;
  const params = { page: blockPage, per_page: blockPerPage, when: blockWhen, kind: blockKind, ...blockRange };
  const useInitialPage = isDefaultPage && !preview;
  const blockList = useQuery({
    queryKey: [...spaceKeys.calendar(spaceId), 'blocks', params, preview],
    queryFn: ({ signal }) => spacesApi.calendarBlocks(spaceId, params, preview, signal),
    enabled: !useInitialPage,
  });
  const blockResult = useInitialPage ? c?.block_page : blockList.data;
  if (data.error) return <ErrorState error={data.error} onRetry={() => void data.refetch()} />;
  if (!c) return <PawLoader layout="section" label="Loading the calendar…" />;

  const start = async () => {
    if (editor.isPending) return;
    try {
      const form = await editor.mutateAsync();
      setWeek(weekOf(form.working_hours));
      setFirstDate(form.first_available_date ?? '');
      setBlocks(form.blocks);
      setAdded([]); setRemovedOld([]); setRemovedIndexes([]); setError(''); setDayErrors({}); setBlockErrors({});
      setEditing(true);
    } catch (e) { toast.error('The calendar editor could not be loaded', messageOf(e)); }
  };
  /**
   * Changes one day's openings. What was wrong with that day is no longer known to be wrong, so
   * its message goes.
   *
   * @param d - The day of the week.
   * @param windows - The day's openings after the change.
   * @returns Nothing.
   */
  const setDay = (d: Day, windows: Window[]) => {
    setWeek((x) => (x ? { ...x, [d]: windows } : x));
    setDayErrors((x) => (x[d] ? { ...x, [d]: undefined } : x));
  };

  /**
   * Changes the block form and takes its messages away: they described the values before the change.
   *
   * @param patch - The fields that changed.
   * @returns Nothing.
   */
  const changeDraft = (patch: Partial<BlockDraft>) => {
    setDraft((x) => ({ ...x, ...patch }));
    setBlockErrors({});
  };

  /**
   * Checks the week and shows each mistake at its own day.
   *
   * @returns Whether the week can be saved.
   */
  const weekIsSound = () => {
    if (!week) return false;
    const found = weekProblems(week);
    setDayErrors(found);
    if (!Object.keys(found).length) return true;
    /* A mistake is shown on the editor, so the review steps aside for it. */
    setReviewing(false);
    setProblemAt({ where: 'week' });
    return false;
  };

  /**
   * Adds the block the form describes. On a calendar that is already stored the review opens at
   * once, so adding and saving are one flow (owner, 23 Dec 2026). A first calendar has nothing to
   * compare with, so its block waits for Save calendar.
   *
   * @returns Nothing.
   */
  const addBlock = () => {
    const found = blockProblems(draft, [...blocks.map((block) => block.entry), ...added], blocks.filter((block) => !block.from_old_site).length + added.length);
    if (found.range || found.to) {
      setBlockErrors(found);
      setProblemAt({ where: 'block' });
      return;
    }
    setAdded((x) => [...x, entryOf(draft, blocks.length + added.length)]);
    setDraft((x) => ({ ...x, range: undefined, repeat: false }));
    setBlockErrors({});
    setError('');
    if (c.has_row && weekIsSound()) setReviewing(true);
  };

  /* The calendar as this edit started: what the review compares with and what Revert goes back to. */
  const stored = editor.data;
  const changes = editing && week && stored ? calendarChanges(stored, { week, firstDate, blocks, added }) : [];
  /**
   * Puts one change back to its stored value, on the editor itself.
   *
   * @param change - The change chosen in the review.
   * @returns Nothing.
   */
  const revert = ({ revert: back }: CalendarChange) => {
    if (!stored) return;
    if (back.kind === 'day') setDay(back.day, weekOf(stored.working_hours)[back.day]);
    else if (back.kind === 'firstDate') setFirstDate(stored.first_available_date ?? '');
    else if (back.kind === 'added') setAdded((list) => list.filter((_, i) => i !== back.index));
    else {
      setBlocks((list) => stored.blocks.filter((block) => block.index === back.index || list.some((kept) => kept.index === block.index)));
      setRemovedIndexes((list) => list.filter((index) => index !== back.index));
      setRemovedOld((list) => list.filter((block) => block.index !== back.index));
    }
    setError('');
    if (changes.length === 1) setReviewing(false);
  };

  /**
   * Checks the calendar, shows what would change, then saves once that is confirmed.
   *
   * @param reviewed - The changes were confirmed in the review.
   * @returns Nothing.
   */
  const submit = async (reviewed = false) => {
    if (!week || savingRef.current) return;
    if (!weekIsSound()) return;
    setError('');
    /* A first calendar has nothing stored to compare with, and an untouched one has nothing to show. */
    if (!reviewed && c.has_row && changes.length) {
      setReviewing(true);
      return;
    }
    savingRef.current = true;
    try {
      const r = await save.mutateAsync({
        working_hours: hoursFrom(week, c.working_hours),
        special_working_hours: [...blocks.filter((b) => !b.from_old_site).map((b) => b.entry), ...added],
        first_available_date: firstDate || null,
        ...(removedOld.length ? { remove_live_block_dates: removedOld.map((block) => block.date) } : {}),
      });
      toast.success(r.created ? 'Calendar created' : 'Calendar saved', 'Guests see the new hours and blocked dates straight away. Nothing is sent to the host.');
      setReviewing(false);
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: spaceKeys.all });
    } catch (e) {
      /* The server's refusal is shown on the editor, so the review steps aside for it. */
      setReviewing(false);
      setError(messageOf(e));
      toast.error('The calendar was not saved', messageOf(e));
    } finally {
      savingRef.current = false;
    }
  };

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
          <StatCard label="Days open a week" value={c.weekly.open_days} icon={<CalendarDays size={18} />} tone="success" />
          <StatCard label="Hours open a week" value={c.weekly.hours} icon={<Clock3 size={18} />} tone="info" />
          <StatCard label="Blocks ahead" value={c.block_page.ahead} icon={<CalendarOff size={18} />} tone="warning" />
          <StatCard label="Bookable from" value={c.bookable_from} icon={<CalendarCheck size={18} />} tone="brand" />
        </div>
      ) : null}
      {!editing ? (
        <Card title="Month at a glance" description="What guests can book on each day, and the bookings already made.">
          <MonthView spaceId={spaceId} currentMonth={c.current_month} />
        </Card>
      ) : null}
      <Card
        title="Opening hours"
        description={`Each week. Times are the space’s own (${c.zone ?? 'its state'}).`}
        actions={
          canEdit && !editing ? (
            <Button variant="primary" icon={<Pencil size={16} aria-hidden="true" />} disabled={editor.isPending} onClick={() => void start()}>
              Edit calendar
            </Button>
          ) : undefined
        }
      >
        {editing && week ? (
          <ul className={cal.editWeek} ref={weekRef}>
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
                      <select className={selectClassName} aria-label={`${d} opening ${i + 1} from`} aria-invalid={dayErrors[d] ? true : undefined} aria-describedby={dayErrors[d] ? `${uid}-${d}-error` : undefined} value={win.from} onChange={(e) => setDay(d, week[d].map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))}>
                        {(TIMES.includes(win.from) ? TIMES : [win.from, ...TIMES]).map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                      <span aria-hidden="true">–</span>
                      <select className={selectClassName} aria-label={`${d} opening ${i + 1} to`} aria-invalid={dayErrors[d] ? true : undefined} aria-describedby={dayErrors[d] ? `${uid}-${d}-error` : undefined} value={win.to} onChange={(e) => setDay(d, week[d].map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))}>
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
                  {dayErrors[d] ? (
                    <p id={`${uid}-${d}-error`} className={cal.problem} role="alert">
                      {dayErrors[d]}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <WeekTimeline week={c.weekly} />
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

      <Card title={blockResult ? `Blocked dates and hours (${blockResult.all_count})` : 'Blocked dates and hours'} description="Days or hours guests cannot book, in the space’s local time. New blocks are listed first.">
        <div className={cal.toolbar}>
          <div className={cal.segmented} role="radiogroup" aria-label="Which blocks">
            {(
              [
                ['upcoming', 'Upcoming'],
                ['past', 'Past'],
                ['all', 'All'],
              ] as const
            ).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={blockWhen === value} onClick={() => filterBlocks(() => setBlockWhen(value))}>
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
        {!useInitialPage && blockList.error ? <ErrorState error={blockList.error} onRetry={() => void blockList.refetch()} /> : null}
        {!blockResult && !blockList.error ? <PawLoader layout="section" label="Loading blocked dates…" /> : null}
        {blockResult && !blockResult.total ? <p className={cal.muted}>{blockResult.all_count ? 'No blocks match these filters.' : 'Nothing blocked.'}</p> : null}
        <ScrollArea key={blockResult?.pagination.page} label="Calendar blocks"
          footer={blockResult && (
            <Pagination pagination={blockResult.pagination} onPage={setBlockPage} onPerPage={(n) => filterBlocks(() => setBlockPerPage(n))} />
          )}
        ><ul className={cal.blocks}>
          {blockResult?.rows.map((it) => {
            const x = it;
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
                  {it.added ? <Badge tone="warning">Not saved yet</Badge> : null}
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
                        setRemovedIndexes((indices) => [...indices, it.index]);
                        setBlocks((list) => list.filter((y) => y.index !== it.index));
                        if (it.fromOldSite) setRemovedOld((r) => [...r, { index: it.index, date: it.date }]);
                      }
                    }}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul></ScrollArea>
        {editing ? (
          <div className={cal.addBlock} ref={blockRef} role="group" aria-labelledby={`${uid}-block-title`}>
            <h3 id={`${uid}-block-title`}>Block a date</h3>
            <p className={cal.blockHint}>{c.has_row ? 'Adding a block opens the review, where you save it.' : 'The block is saved with the calendar.'}</p>
            <div className={cal.addRow}>
              <DateRangePicker label="Date or dates" emptyText="Choose dates" ahead value={draft.range} errorId={blockErrors.range ? `${uid}-block-range-error` : undefined} onChange={(v) => changeDraft({ range: v ?? undefined })} />
              <fieldset className={styles.yesNo}>
                <legend>What to block</legend>
                <label className={`${styles.pill} ${draft.closed ? styles.pillOn : ''}`}>
                  <input type="radio" className="visually-hidden" checked={draft.closed} onChange={() => changeDraft({ closed: true })} />
                  The whole day
                </label>
                <label className={`${styles.pill} ${!draft.closed ? styles.pillOn : ''}`}>
                  <input type="radio" className="visually-hidden" checked={!draft.closed} onChange={() => changeDraft({ closed: false })} />
                  Some hours
                </label>
              </fieldset>
              {!draft.closed ? (
                <span className={cal.window}>
                  <select className={selectClassName} aria-label="Blocked from" value={draft.from} onChange={(e) => changeDraft({ from: e.target.value })}>
                    {TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                  <span aria-hidden="true">–</span>
                  <select className={selectClassName} aria-label="Blocked to" aria-invalid={blockErrors.to ? true : undefined} aria-describedby={blockErrors.to ? `${uid}-block-to-error` : undefined} value={draft.to} onChange={(e) => changeDraft({ to: e.target.value })}>
                    {TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </span>
              ) : null}
              <label className={cal.repeat}>
                <input type="checkbox" checked={draft.repeat} onChange={(e) => changeDraft({ repeat: e.target.checked })} /> Repeat every week
              </label>
              <Button variant="secondary" icon={<CalendarPlus size={16} aria-hidden="true" />} onClick={addBlock}>
                Add block
              </Button>
            </div>
            {blockErrors.range ? (
              <p id={`${uid}-block-range-error`} className={cal.problem} role="alert">
                {blockErrors.range}
              </p>
            ) : null}
            {blockErrors.to ? (
              <p id={`${uid}-block-to-error`} className={cal.problem} role="alert">
                {blockErrors.to}
              </p>
            ) : null}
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
        <div className={`${styles.stickyFooter} ${changes.length ? cal.barUnsaved : ''}`}>
          {/* One line that is always there, so a screen reader hears the count change. */}
          <span className={changes.length ? cal.unsaved : 'text-muted'} role="status">
            {changes.length ? (
              <>
                <strong>
                  {changes.length} unsaved {changes.length === 1 ? 'change' : 'changes'}
                </strong>
                <span className={cal.unsavedMore}>. Guests see {changes.length === 1 ? 'it' : 'them'} only after you save the calendar.</span>
              </>
            ) : (
              'Saving changes what guests can book straight away.'
            )}
          </span>
          <Button onClick={() => setEditing(false)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button variant="primary" className={changes.length ? (cal.saveReady ?? '') : ''} icon={<Save size={16} aria-hidden="true" />} loading={save.isPending} onClick={() => void submit()}>
            Save calendar
          </Button>
        </div>
      ) : null}
      <ReviewChangesDialog open={reviewing && changes.length > 0} changes={changes} busy={save.isPending} onConfirm={() => void submit(true)} onClose={() => setReviewing(false)} onRevert={revert} />
    </div>
  );
}
