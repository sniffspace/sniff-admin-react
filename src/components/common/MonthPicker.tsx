import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTHS, addMonths, partsOf, siteToday } from '@/lib/day';
import { calendarPosition } from './calendarPosition';
import calendar from './DatePicker.module.css';
import styles from './MonthPicker.module.css';

export interface MonthPickerProps {
  /** What the control does ("Go to month"); the shown month is added to it. */
  label: string;
  /** The shown month as 'YYYY-MM', or '' while it is being loaded. */
  value: string;
  /** Called with the chosen month ('YYYY-MM'). */
  onChange: (month: string) => void;
  /** The first month that can be chosen. */
  min?: string;
  /** The last month that can be chosen. */
  max?: string;
}

const COLUMNS = 3;
const monthName = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
const shift = (month: string, by: number) => addMonths(month + '-01', by).slice(0, 7);

/**
 * The month shown by a calendar, as a button that opens a year of months in the admin's own calendar card.
 *
 * @param {MonthPickerProps} props - The shown month, its limits and the change handler.
 * @returns {JSX.Element} The month button and, while open, its month list.
 */
export function MonthPicker({ label, value, onChange, min = '1900-01', max = '2099-12' }: MonthPickerProps) {
  const thisMonth = siteToday().slice(0, 7);
  const [open, setOpen] = useState(false);
  const [focusMonth, setFocusMonth] = useState(value || thisMonth);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  const clamp = (month: string) => (month < min ? min : month > max ? max : month);
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const goTo = (month: string, focus: boolean) => {
    setFocusMonth(clamp(month));
    moveFocus.current = focus;
  };
  const pick = (month: string) => {
    if (month !== value) onChange(month);
    close(true);
  };

  useLayoutEffect(() => {
    if (open && triggerRef.current && popRef.current) setPlace(calendarPosition(triggerRef.current.getBoundingClientRect(), popRef.current));
  }, [open]);

  useEffect(() => {
    if (!open || !place || !moveFocus.current) return;
    moveFocus.current = false;
    popRef.current?.querySelector<HTMLButtonElement>(`button[data-month="${focusMonth}"]`)?.focus({ preventScroll: true });
  }, [open, place, focusMonth]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close(true);
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!popRef.current?.contains(target) && !triggerRef.current?.contains(target)) close(false);
    };
    const anchor = triggerRef.current?.getBoundingClientRect();
    const onMove = (event: Event) => {
      const current = triggerRef.current?.getBoundingClientRect();
      if (event.type === 'scroll' && current?.top === anchor?.top && current?.left === anchor?.left) return;
      close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const onMonthKey = (event: KeyboardEvent<HTMLButtonElement>, month: string) => {
    const column = (Number(month.slice(5)) - 1) % COLUMNS;
    const moves: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS,
      PageUp: -12, PageDown: 12, Home: -column, End: COLUMNS - 1 - column,
    };
    const by = moves[event.key];
    if (by === undefined) return;
    event.preventDefault();
    goTo(shift(month, by), true);
  };

  const year = partsOf(focusMonth + '-01')[0];
  const months = MONTHS.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  return (
    <>
      <button ref={triggerRef} type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open}
        aria-label={value ? `${label}: ${monthName(value)}` : label}
        onClick={() => {
          if (open) return close(true);
          setPlace(null);
          goTo(value || thisMonth, true);
          setOpen(true);
        }}>
        <CalendarDays size={18} aria-hidden="true" />
        <span>{value ? monthName(value) : 'Choose month'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open ? createPortal(
        <div ref={popRef} className={`${calendar.popover} ${styles.popover}`} role="dialog" aria-label={label}
          onBlur={(event) => {
            if (event.relatedTarget && event.relatedTarget !== triggerRef.current && !event.currentTarget.contains(event.relatedTarget)) close(false);
          }}
          style={{ top: place?.top ?? -9999, left: place?.left ?? -9999, visibility: place ? 'visible' : 'hidden' }}>
          <div className={calendar.head}>
            <button type="button" className={calendar.navButton} aria-label="Previous year" disabled={`${year - 1}-12` < min} onClick={() => goTo(shift(focusMonth, -12), false)}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <strong className={styles.year} aria-live="polite">{year}</strong>
            <button type="button" className={calendar.navButton} aria-label="Next year" disabled={`${year + 1}-01` > max} onClick={() => goTo(shift(focusMonth, 12), false)}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.months} role="group" aria-label={String(year)}>
            {months.map((month) => (
              <button key={month} type="button" data-month={month} aria-label={monthName(month)} aria-pressed={month === value}
                aria-current={month === thisMonth ? 'date' : undefined} className={styles.month} disabled={month < min || month > max}
                tabIndex={month === focusMonth ? 0 : -1} onClick={() => pick(month)} onKeyDown={(event) => onMonthKey(event, month)}>
                {monthName(month).slice(0, 3)}
              </button>
            ))}
          </div>
          {thisMonth >= min && thisMonth <= max ? (
            <div className={`${calendar.footer} ${styles.footer}`}>
              <button type="button" className={calendar.ghost} onClick={() => pick(thisMonth)}>This month</button>
            </div>
          ) : null}
        </div>,
        document.body,
      ) : null}
    </>
  );
}
