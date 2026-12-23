import { formatDay as label } from '@/lib/format';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { DateRange } from '@/types';
import { calendarPosition } from './calendarPosition';
import styles from './DateRangePicker.module.css';

/* Days are plain 'YYYY-MM-DD' strings (the site's calendar day), never Date objects
   with a time, so a range can never shift across a time zone. */
type Day = string;
const pad = (n: number) => String(n).padStart(2, '0');
const toDay = (y: number, m: number, d: number): Day => `${y}-${pad(m + 1)}-${pad(d)}`;
const parts = (day: Day) => day.split('-').map(Number) as [number, number, number];
const addDays = (day: Day, n: number): Day => {
  const [y, m, d] = parts(day);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return toDay(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
};
/* "Today" is the site's day (Sydney), the same day the server filters on. */
const siteToday = (): Day => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p.slice(0, 10);
};
const monthTitle = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

/**
 * Lists the quick ranges. A record of the past ends at today; a calendar of visits covers the whole
 * month or year, because the days still to come hold bookings too.
 *
 * @param today - The site's day.
 * @param ahead - Whether the field chooses days to come.
 * @returns The ranges in the order they are offered.
 */
const presets = (today: Day, ahead: boolean): { key: string; label: string; range: DateRange }[] => {
  const [y, m] = parts(today);
  const monthStart = toDay(y, m - 1, 1);
  const lastMonthStart = toDay(m === 1 ? y - 1 : y, m === 1 ? 11 : m - 2, 1);
  const monthOf = (n: number): DateRange => {
    const start = new Date(Date.UTC(y, m - 1 + n, 1));
    const end = new Date(Date.UTC(y, m + n, 0));
    return { from: toDay(start.getUTCFullYear(), start.getUTCMonth(), 1), to: toDay(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) };
  };
  if (ahead) return [
    { key: 'today', label: 'Today', range: { from: today, to: today } },
    { key: 'tomorrow', label: 'Tomorrow', range: { from: addDays(today, 1), to: addDays(today, 1) } },
    { key: 'next7', label: 'Next 7 days', range: { from: today, to: addDays(today, 6) } },
    { key: 'next30', label: 'Next 30 days', range: { from: today, to: addDays(today, 29) } },
    { key: 'month', label: 'This month', range: monthOf(0) },
    { key: 'nextmonth', label: 'Next month', range: monthOf(1) },
    { key: 'lastmonth', label: 'Last month', range: monthOf(-1) },
    { key: 'year', label: 'This year', range: { from: `${y}-01-01`, to: `${y}-12-31` } },
  ];
  return [
    { key: 'today', label: 'Today', range: { from: today, to: today } },
    { key: 'yesterday', label: 'Yesterday', range: { from: addDays(today, -1), to: addDays(today, -1) } },
    { key: '7', label: 'Last 7 days', range: { from: addDays(today, -6), to: today } },
    { key: '30', label: 'Last 30 days', range: { from: addDays(today, -29), to: today } },
    { key: 'month', label: 'This month', range: { from: monthStart, to: today } },
    { key: 'lastmonth', label: 'Last month', range: { from: lastMonthStart, to: addDays(monthStart, -1) } },
    { key: 'year', label: 'This year', range: { from: `${y}-01-01`, to: today } },
    { key: 'lastyear', label: 'Last year', range: { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` } },
  ];
};

function Month({ year, month, from, to, hover, today, onPick, onHover }: { year: number; month: number; from?: Day; to?: Day; hover?: Day; today: Day; onPick: (d: Day) => void; onHover: (d?: Day) => void }) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
  const lead = (first + 6) % 7; // weeks start on Monday (Australia)
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const end = to ?? (from && hover && hover > from ? hover : undefined);
  const cells: (Day | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => toDay(year, month, i + 1))];
  return (
    <div className={styles.month}>
      <p className={styles.monthTitle}>{monthTitle(year, month)}</p>
      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className={styles.days} role="group" aria-label={monthTitle(year, month)}>
        {cells.map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              className={[
                styles.day,
                d === today ? styles.today : '',
                from && end && d > from && d < end ? styles.inRange : '',
                d === from ? styles.start : '',
                d === end ? styles.end : '',
              ].join(' ')}
              aria-label={label(d)}
              aria-pressed={d === from || d === end}
              onClick={() => onPick(d)}
              onMouseEnter={() => onHover(d)}
              onFocus={() => onHover(d)}
            >
              {d.slice(8)}
            </button>
          ) : (
            <span key={`blank-${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

export interface DateRangePickerProps {
  label: string;
  value: DateRange | undefined;
  onChange: (value: DateRange | undefined) => void;
  /** What the button says while nothing is chosen (a filter: "Any time"). */
  emptyText?: string;
  /** Put the label inside the button when it is the only visible date control. */
  compact?: boolean;
  /** Include the visible range. Keep the label for generic prompts shared by several filters. */
  announceRange?: boolean | 'with-label';
  /** For choosing days to come (a calendar block): open on this month and the next, not last month and this one. */
  ahead?: boolean;
  /** The id of the message that says what is wrong with these dates: the button is marked and described by it. */
  errorId?: string | undefined;
}

/**
 * One button that opens a two-month calendar with quick presets: click the first
 * day, then the last (a single day is clicked twice, or Apply after one click).
 * Apply sets the filter; Escape or Cancel leaves it as it was.
 */
export function DateRangePicker({ label: title, value, onChange, emptyText = 'Any time', compact = false, announceRange = false, ahead = false, errorId }: DateRangePickerProps) {
  const today = siteToday();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>({});
  const [hover, setHover] = useState<Day | undefined>();
  const [view, setView] = useState(() => {
    const [y, m] = parts(value?.from ?? value?.to ?? today);
    return { year: y, month: m - 1 };
  });
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const openPicker = () => {
    setDraft({ from: value?.from, to: value?.to });
    setHover(undefined);
    const [y, m] = parts(value?.from ?? value?.to ?? today);
    const singleMonth = window.matchMedia?.('(max-width: 760px)').matches;
    const startAtChosenMonth = singleMonth || value?.from || value?.to || ahead;
    const firstMonth = new Date(Date.UTC(y, startAtChosenMonth ? m - 1 : m - 2, 1));
    setView({ year: firstMonth.getUTCFullYear(), month: firstMonth.getUTCMonth() });
    setPlace(null);
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (open && buttonRef.current && popRef.current) {
      setPlace(calendarPosition(buttonRef.current.getBoundingClientRect(), popRef.current));
    }
  }, [open, view]);

  useLayoutEffect(() => {
    if (open && place && popRef.current && !popRef.current.contains(document.activeElement)) {
      popRef.current.focus({ preventScroll: true });
    }
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    const anchor = buttonRef.current?.getBoundingClientRect();
    const onScroll = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      const current = buttonRef.current?.getBoundingClientRect();
      /* A queued scroll from bringing the trigger into view predates the click. */
      if (e.type === 'scroll' && current?.top === anchor?.top && current?.left === anchor?.left) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onScroll);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const pick = (d: Day) => {
    setDraft((cur) => {
      if (!cur.from || cur.to) return { from: d, to: undefined };
      return d < cur.from ? { from: d, to: cur.from } : { from: cur.from, to: d };
    });
  };
  const apply = (range: DateRange = draft) => {
    const from = range.from;
    const to = range.to ?? range.from;
    onChange(from ? { from, to } : undefined);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const second = view.month === 11 ? { year: view.year + 1, month: 0 } : { year: view.year, month: view.month + 1 };
  const move = (n: number) =>
    setView((v) => {
      const total = v.year * 12 + v.month + n;
      return { year: Math.floor(total / 12), month: total % 12 };
    });
  const list = useMemo(() => presets(today, ahead), [today, ahead]);
  /* A label can have spaces ("Went live"); an id with spaces breaks aria-labelledby, so the ids come from useId. */
  const uid = useId();
  const summary = value?.from && value.to
    ? (value.from === value.to ? label(value.from) : `${label(value.from)} – ${label(value.to)}`)
    : value?.from ? `From ${label(value.from)}` : value?.to ? `Until ${label(value.to)}` : emptyText;
  const hasValue = Boolean(value?.from || value?.to);
  const summaryNamesControl = announceRange === true && !hasValue;

  return (
    <div className={styles.control}>
      <span className={compact ? 'visually-hidden' : styles.title} id={uid}>
        {title}
      </span>
      <div className={styles.triggerRow}>
        <button
          ref={buttonRef}
          type="button"
          className={`${styles.trigger} ${hasValue ? styles.triggerSet : ''} ${errorId ? styles.triggerInvalid : ''}`}
          data-invalid={errorId ? 'true' : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-labelledby={summaryNamesControl ? `${uid}-value` : announceRange || (compact && hasValue) ? `${uid} ${uid}-value` : uid}
          aria-describedby={[compact || announceRange ? '' : `${uid}-value`, errorId ?? ''].filter(Boolean).join(' ') || undefined}
          onClick={() => (open ? setOpen(false) : openPicker())}
        >
          <CalendarDays size={16} aria-hidden="true" />
          <span id={`${uid}-value`} className={styles.summary}>
            {summary}
          </span>
        </button>
        {hasValue ? (
          <button type="button" className={styles.clear} aria-label={`Clear ${title}`} onClick={() => { onChange(undefined); buttonRef.current?.focus(); }}>
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {open
        ? createPortal(
            <div
              ref={popRef}
              className={styles.popover}
              role="dialog"
              tabIndex={-1}
              aria-label={`${title}: choose dates`}
              onBlur={(event) => {
                if (event.relatedTarget && event.relatedTarget !== buttonRef.current && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
              }}
              style={{ top: place?.top ?? -9999, left: place?.left ?? -9999, visibility: place ? 'visible' : 'hidden' }}
            >
              <ul className={styles.presets} aria-label="Quick ranges">
                {list.map((p) => (
                  <li key={p.key}>
                    <button type="button" className={draft.from === p.range.from && draft.to === p.range.to ? styles.presetOn : ''} onClick={() => apply(p.range)}>
                      {p.label}
                    </button>
                  </li>
                ))}
              </ul>
              <div className={styles.body}>
                <div className={styles.nav}>
                  <button type="button" aria-label="Previous month" onClick={() => move(-1)}>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Next month" onClick={() => move(1)}>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
                <div className={styles.months} onMouseLeave={() => setHover(undefined)}>
                  <Month year={view.year} month={view.month} from={draft.from} to={draft.to} hover={hover} today={today} onPick={pick} onHover={setHover} />
                  <Month year={second.year} month={second.month} from={draft.from} to={draft.to} hover={hover} today={today} onPick={pick} onHover={setHover} />
                </div>
                <div className={styles.footer}>
                  <span className={styles.chosen} aria-live="polite">
                    {draft.from ? `${label(draft.from)} – ${draft.to ? label(draft.to) : 'choose the last day'}` : 'Choose the first day'}
                  </span>
                  <button type="button" className={styles.ghost} onClick={() => setDraft({})}>
                    Reset
                  </button>
                  <button type="button" className={styles.ghost} onClick={() => {
                    setOpen(false);
                    buttonRef.current?.focus({ preventScroll: true });
                  }}>
                    Cancel
                  </button>
                  <button type="button" className={styles.apply} disabled={!draft.from} onClick={() => apply()}>
                    Apply
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
