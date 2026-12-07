import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatDay } from '@/lib/format';
import { calendarPosition } from './calendarPosition';
import { MONTHS, WEEKDAYS, addDays, addMonths, longLabel, maskTypedDay, parseTypedDay, partsOf, siteToday, toDay, weekdayOf } from '@/lib/day';
import type { Day } from '@/lib/day';
import styles from './DatePicker.module.css';

export interface DatePickerProps {
  /** The text box's id (Field hands it over, so the label points at the box). */
  id?: string;
  /** The field's name, for the calendar's own labels ("Choose date of birth"). */
  label: string;
  /** The chosen day as 'YYYY-MM-DD', or '' for none. */
  value: string;
  /** Called with the new day ('YYYY-MM-DD'), or '' when the box is emptied or cleared. */
  onChange: (value: string) => void;
  /** The first day that can be chosen ('YYYY-MM-DD'); earlier days are greyed out and cannot be typed. */
  min?: string;
  /** The last day that can be chosen; later days are greyed out and cannot be typed. */
  max?: string;
  /** What the empty box says (the app's words: "Select date"). */
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  /** Show a clear button while a day is chosen (an optional field). */
  clearable?: boolean;
}

/**
 * The admin's date field (owner, 3 Dec 2026: every date field uses this date picker): type
 * the day as dd/mm/yyyy, or open the calendar - month and year lists for a quick jump, days outside min / max
 * greyed out, today marked, arrow keys, Page Up / Down, Home / End and Enter. A typed day outside the range or
 * one that does not exist is not taken: the box goes back to the chosen day when it loses focus.
 *
 * @param {DatePickerProps} props - The field's value, range and wiring.
 * @returns {JSX.Element} The text box with its calendar button and, while open, the calendar.
 */
export function DatePicker({ id, label, value, onChange, min, max, placeholder = 'Select date', disabled, invalid, describedBy, clearable = false }: DatePickerProps) {
  const today = siteToday();
  const [text, setText] = useState(value ? formatDay(value) : '');
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [focusDay, setFocusDay] = useState<Day>(value || today);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  const inRange = (day: Day) => (!min || day >= min) && (!max || day <= max);
  const clamp = (day: Day) => (min && day < min ? min : max && day > max ? max : day);

  /* The box shows the chosen day whenever the person is not typing (a value set from outside included). */
  useEffect(() => {
    if (!typing) setText(value ? formatDay(value) : '');
  }, [value, typing]);

  /**
   * Takes the typed text: a real day inside the range becomes the value; on leaving the box anything else goes
   * back to the chosen day, and an empty box clears it.
   *
   * @param {string} typed - The text in the box.
   * @param {boolean} leaving - True when the box loses focus or Enter is pressed.
   * @returns {void}
   */
  const take = (typed: string, leaving: boolean) => {
    if (!typed.trim()) {
      if (leaving && value) onChange('');
      return;
    }
    const day = parseTypedDay(typed);
    if (day && inRange(day)) {
      if (day !== value) onChange(day);
      if (leaving) setText(formatDay(day));
      return;
    }
    if (leaving) setText(value ? formatDay(value) : '');
  };

  const openCalendar = () => {
    if (disabled) return;
    setFocusDay(clamp(value || today));
    setPlace(null);
    setOpen(true);
    moveFocus.current = true;
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) inputRef.current?.focus();
  };
  const pick = (day: Day) => {
    if (!inRange(day)) return;
    setTyping(false);
    onChange(day);
    close(true);
  };

  useLayoutEffect(() => {
    if (open && wrapRef.current && popRef.current) {
      setPlace(calendarPosition(wrapRef.current.getBoundingClientRect(), popRef.current));
    }
  }, [open, focusDay]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !wrapRef.current?.contains(t)) close(false);
    };
    const anchor = wrapRef.current?.getBoundingClientRect();
    const onScroll = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      const current = wrapRef.current?.getBoundingClientRect();
      if (e.type === 'scroll' && current?.top === anchor?.top && current?.left === anchor?.left) return;
      close(false);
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

  /* Keyboard moves land on the focused day once it is drawn. */
  useEffect(() => {
    if (!open || !place || !moveFocus.current) return;
    moveFocus.current = false;
    popRef.current?.querySelector<HTMLButtonElement>(`button[data-day="${focusDay}"]`)?.focus({ preventScroll: true });
  }, [open, place, focusDay]);

  const [viewYear, viewMonth] = partsOf(focusDay);
  const thisYear = partsOf(today)[0];
  const valueYear = value ? partsOf(value)[0] : thisYear;
  const years = useMemo(() => {
    const first = Math.min(min ? partsOf(min)[0] : thisYear - 30, valueYear, viewYear);
    const last = Math.max(max ? partsOf(max)[0] : thisYear + 10, valueYear, viewYear);
    return Array.from({ length: last - first + 1 }, (_, i) => last - i);
  }, [min, max, thisYear, valueYear, viewYear]);

  const monthStart = toDay(viewYear, viewMonth - 1, 1);
  const monthEnd = toDay(viewYear, viewMonth, 0);
  const lead = weekdayOf(monthStart); // weeks start on Monday (Australia)
  const cells: (Day | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: partsOf(monthEnd)[2] }, (_, i) => toDay(viewYear, viewMonth - 1, i + 1))];
  const canPrev = !min || addDays(monthStart, -1) >= min;
  const canNext = !max || addDays(monthEnd, 1) <= max;

  const goTo = (day: Day, focus = true) => {
    setFocusDay(clamp(day));
    moveFocus.current = focus;
  };
  const onDayKey = (event: KeyboardEvent<HTMLButtonElement>, day: Day) => {
    const moves: Record<string, () => Day> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      PageUp: () => addMonths(day, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(day, event.shiftKey ? 12 : 1),
      Home: () => addDays(day, -weekdayOf(day)),
      End: () => addDays(day, 6 - weekdayOf(day)),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    goTo(move());
  };

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <input
        ref={inputRef}
        id={id}
        className={`${styles.input} ${invalid ? styles.inputInvalid : ''}`}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        onChange={(event) => {
          const masked = maskTypedDay(event.target.value);
          setTyping(true);
          setText(masked);
          take(masked, false);
        }}
        onBlur={() => {
          setTyping(false);
          take(text, true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            setTyping(false);
            take(text, true);
          } else if (event.key === 'ArrowDown' && (event.altKey || !open)) {
            event.preventDefault();
            openCalendar();
          }
        }}
      />
      {clearable && value && !disabled ? (
        <button type="button" className={styles.clear} aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { setTyping(false); onChange(''); inputRef.current?.focus(); }}>
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
      <button type="button" className={styles.calendarButton} aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={open}
        disabled={disabled} onClick={() => (open ? close(true) : openCalendar())}>
        <CalendarDays size={18} aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <div ref={popRef} className={styles.popover} role="dialog" aria-label={`${label}: choose a date`}
              style={{ top: place?.top ?? -9999, left: place?.left ?? -9999, visibility: place ? 'visible' : 'hidden' }}>
              <div className={styles.head}>
                <button type="button" className={styles.navButton} aria-label="Previous month" disabled={!canPrev} onClick={() => goTo(addMonths(focusDay, -1), false)}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <select className={styles.select} aria-label="Month" value={viewMonth}
                  onChange={(event) => goTo(toDay(viewYear, Number(event.target.value) - 1, Math.min(partsOf(focusDay)[2], new Date(Date.UTC(viewYear, Number(event.target.value), 0)).getUTCDate())), false)}>
                  {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
                </select>
                <select className={`${styles.select} ${styles.yearSelect}`} aria-label="Year" value={viewYear}
                  onChange={(event) => goTo(toDay(Number(event.target.value), viewMonth - 1, Math.min(partsOf(focusDay)[2], new Date(Date.UTC(Number(event.target.value), viewMonth, 0)).getUTCDate())), false)}>
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
                <button type="button" className={styles.navButton} aria-label="Next month" disabled={!canNext} onClick={() => goTo(addMonths(focusDay, 1), false)}>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
              <div className={styles.weekdays} aria-hidden="true">
                {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
              </div>
              <div className={styles.days} role="group" aria-label={`${MONTHS[viewMonth - 1]} ${viewYear}`}>
                {cells.map((day, i) =>
                  day ? (
                    <button key={day} type="button" data-day={day}
                      className={[styles.day, day === today ? styles.today : '', day === value ? styles.chosen : ''].join(' ')}
                      aria-label={longLabel(day)} aria-pressed={day === value} aria-current={day === today ? 'date' : undefined}
                      disabled={!inRange(day)} tabIndex={day === focusDay ? 0 : -1}
                      onClick={() => pick(day)} onKeyDown={(event) => onDayKey(event, day)} onFocus={() => setFocusDay(day)}>
                      {partsOf(day)[2]}
                    </button>
                  ) : (
                    <span key={`blank-${i}`} />
                  ),
                )}
              </div>
              <div className={styles.footer}>
                <span className={styles.note}>{min && max ? `${formatDay(min)} – ${formatDay(max)}` : max ? `Up to ${formatDay(max)}` : min ? `From ${formatDay(min)}` : 'Type dd/mm/yyyy or choose a day'}</span>
                {inRange(today) ? <button type="button" className={styles.ghost} onClick={() => pick(today)}>Today</button> : null}
                {clearable && value ? <button type="button" className={styles.ghost} onClick={() => { setTyping(false); onChange(''); close(true); }}>Clear</button> : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
