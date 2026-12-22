import { ColumnContext } from '@/components/columns/columnModel';
import { formatDay } from '@/lib/format';
import { SliderFilter } from './SliderFilter';
import { MinimumRating, ReviewStars } from './StarRatingFilter';
import { lazy, Suspense, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { DateRange, FilterDef, FilterValue, NumberRange, Option, OptionInput } from '@/types';
import { http } from '@/lib/http';
import { Button, inputClassName, selectClassName } from '@/components/ui';
import { isEmptyFilter } from '@/hooks/useServerTable';
import { DateRangePicker } from './DateRangePicker';
import { PickerFilter } from './PickerFilter';
import { usePickerLabel } from './pickerOptions';
import { listToolSlot } from './listToolSlot';
import styles from './FilterPanel.module.css';

const DatePicker = lazy(() => import('./DatePicker').then(({ DatePicker }) => ({ default: DatePicker })));

export interface FilterPanelProps {
  filters: FilterDef[];
  values: Record<string, FilterValue>;
  onChange: (key: string, value: FilterValue | undefined) => void;
  onClear: () => void;
  activeCount: number;
  onOpenChange?: (open: boolean) => void;
  embedded?: boolean;
  /** A separate table heading hosts the column control when it contains the row legend. */
  separateLegend?: boolean;
  extraChips?: { key: string; label: string; value: number | string }[];
  children?: ReactNode;
  /** The list's search box, shown on the same toolbar row as the Filters button. */
  search?: ReactNode;
  /** Shown at the far end of the toolbar row (a list's row-colour key); on a phone it takes its own line. */
  aside?: ReactNode;
  /** A page's own controls that are always shown, straight after the search (a month and a year). */
  inline?: ReactNode;
}

const toOption = (input: OptionInput): Option => (typeof input === 'string' ? { value: input, label: input } : input);

function useOptions(def: FilterDef): Option[] {
  const remote = 'optionsFrom' in def ? def.optionsFrom : undefined;
  const query = useQuery({
    queryKey: ['options', remote],
    queryFn: ({ signal }) => http.get<OptionInput[]>(remote ?? '', { signal }),
    enabled: Boolean(remote),
    staleTime: 10 * 60_000,
  });
  if (remote) return (query.data ?? []).map(toOption);
  return 'options' in def ? def.options.map(toOption) : [];
}

function labelFor(def: FilterDef, value: FilterValue, options: Option[]): string {
  if (Array.isArray(value)) return value.map((v) => options.find((o) => o.value === v)?.label ?? v).join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') {
    if ('from' in value || 'to' in value) {
      const r = value as DateRange;
      if (r.from && r.to) return r.from === r.to ? formatDay(r.from) : `${formatDay(r.from)} – ${formatDay(r.to)}`;
      return r.from ? `from ${formatDay(r.from)}` : r.to ? `until ${formatDay(r.to)}` : '';
    }
    const r = value as NumberRange;
    if (def.type === 'starrange' || def.type === 'sliderrange') {
      const unit = def.type === 'starrange' ? ' stars' : '';
      const format = (n: number) => def.type === 'sliderrange' ? '$' + n : String(n);
      if (r.min != null && r.max != null) {
        if (r.min === r.max) return format(r.min) + (unit && r.min === 1 ? ' star' : unit);
        return format(r.min) + '–' + format(r.max) + unit;
      }
      return r.min != null ? format(r.min) + unit + ' or more' : r.max != null ? 'Up to ' + format(r.max) + unit : '';
    }
    return [r.min !== undefined ? `min ${r.min}` : '', r.max !== undefined ? `max ${r.max}` : ''].filter(Boolean).join(' ');
  }
  if (def.type === 'select' || def.type === 'multiselect') return options.find((o) => o.value === value)?.label ?? String(value);
  if (def.type === 'date') return formatDay(String(value));
  if (def.type === 'ratingmin') return value + ' stars or more';
  return String(value);
}

/** Commits a typed filter after a pause or on Enter, and immediately when a suggestion is selected.
 * @param props - Current URL value, constraints, suggestions and change handler.
 * @returns A labelled filter input.
 */
function TypedFilter({ id, label, value, options, numeric, maxLength, placeholder, onChange }: {
  id: string; label: string; value: string; options: Option[]; numeric?: boolean; maxLength?: number;
  placeholder?: string; onChange: (value: FilterValue | undefined) => void;
}) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const handler = useRef(onChange);
  useEffect(() => { handler.current = onChange; }, [onChange]);
  useEffect(() => { setDraft(value); return () => clearTimeout(timer.current); }, [value]);
  function commit(text: string) {
    clearTimeout(timer.current);
    if (text !== value) handler.current(text || undefined);
  }
  return (
    <div className={styles.control}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className={inputClassName} type={numeric ? 'number' : 'text'}
        min={numeric ? 1 : undefined} max={numeric ? 2147483647 : undefined} step={numeric ? 1 : undefined}
        maxLength={maxLength} placeholder={placeholder} list={options.length ? id + '-options' : undefined}
        value={draft} onChange={event => {
          const text = event.target.value;
          setDraft(text);
          clearTimeout(timer.current);
          if (!event.target.validity.valid) return;
          if (!text || options.some(option => option.value === text)) commit(text);
          else timer.current = setTimeout(() => commit(text), 350);
        }} onKeyDown={event => { if (event.key === 'Enter' && event.currentTarget.validity.valid) commit(draft); }} />
      {options.length ? <datalist id={id + '-options'}>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</datalist> : null}
    </div>
  );
}

function FilterControl({ def, value, onChange }: { def: FilterDef; value: FilterValue | undefined; onChange: (v: FilterValue | undefined) => void }) {
  const id = useId();
  const options = useOptions(def);
  const placeholder = 'placeholder' in def ? def.placeholder : undefined;

  switch (def.type) {
    case 'text':
    case 'number':
      return (
        <label className={styles.control} htmlFor={id}>
          <span>{def.label}</span>
          <input
            id={id}
            className={inputClassName}
            type={def.type}
            inputMode={def.type === 'number' ? 'decimal' : undefined}
            placeholder={placeholder}
            value={typeof value === 'string' ? value : ''}
            onChange={(e) => onChange(e.target.value || undefined)}
          />
        </label>
      );
    case 'suggest':
    case 'id':
      return <TypedFilter id={id} label={def.label} value={typeof value === 'string' ? value : ''} options={options}
        numeric={def.type === 'id'} maxLength={def.type === 'suggest' ? def.maxLength : undefined}
        placeholder={placeholder} onChange={onChange} />;
    case 'select':
      return (
        <label className={styles.control} htmlFor={id}>
          <span>{def.label}</span>
          <select id={id} className={selectClassName} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">{placeholder ?? 'Any'}</option>
            {options.map((o) => (
              <option key={o.value} value={o.value} disabled={o.disabled}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      );
    case 'multiselect': {
      /* The address cannot tell one ticked box from a plain value (?account_type=dog), so a
         single value arrives as text: it is still a ticked box, never "nothing chosen". */
      const chosen = Array.isArray(value) ? value : typeof value === 'string' && value ? [value] : [];
      return (
        <fieldset className={styles.control}>
          <legend>{def.label}</legend>
          <div className={styles.checks}>
            {options.map((o) => (
              <label key={o.value} className={styles.check}>
                <input
                  type="checkbox"
                  disabled={o.disabled}
                  checked={chosen.includes(o.value)}
                  onChange={(e) => {
                    const next = e.target.checked ? [...chosen, o.value] : chosen.filter((v) => v !== o.value);
                    onChange(next.length ? next : undefined);
                  }}
                />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
    case 'boolean':
      return (
        <label className={styles.control} htmlFor={id}>
          <span>{def.label}</span>
          <select
            id={id}
            className={selectClassName}
            value={value === true ? 'true' : value === false ? 'false' : ''}
            onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'true')}
          >
            <option value="">Any</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
      );
    case 'date':
      return (
        <div className={styles.control}>
          <label htmlFor={id}>{def.label}</label>
          <Suspense fallback={<input id={id} className={inputClassName} aria-busy="true" placeholder="Select date" disabled />}>
            <DatePicker id={id} label={def.label} value={typeof value === 'string' ? value : ''} onChange={(day) => onChange(day || undefined)} clearable />
          </Suspense>
        </div>
      );
    case 'picker':
      return <PickerFilter label={def.label} source={def.source} value={typeof value === 'string' ? value : undefined} onChange={(v) => onChange(v)} placeholder={placeholder} />;
    case 'daterange':
      return <DateRangePicker label={def.label} ahead={def.ahead} announceRange="with-label" value={value && typeof value === 'object' && !Array.isArray(value) ? (value as DateRange) : undefined} onChange={(v) => onChange(v)} />;
    case 'sliderrange': {
      const range = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as NumberRange;
      return <SliderFilter label={def.label} floor={def.floor} ceiling={def.ceiling} limit={def.limit} step={def.step} range={range} onChange={onChange} />;
    }
    case 'starrange':
      return <ReviewStars label={def.label} range={value && typeof value === 'object' && !Array.isArray(value) ? value as NumberRange : {}} onChange={onChange} />;
    case 'ratingmin':
      return <MinimumRating label={def.label} value={typeof value === 'string' ? value : ''} onChange={onChange} />;
    case 'numberrange': {
      const range = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as NumberRange;
      const set = (patch: Partial<NumberRange>) => {
        const next = { ...range, ...patch };
        onChange(next.min !== undefined || next.max !== undefined ? next : undefined);
      };
      const num = (s: string) => (s === '' ? undefined : Number(s));
      return (
        <fieldset className={styles.control}>
          <legend>{def.label}</legend>
          <div className={styles.range}>
            <input className={inputClassName} type="number" inputMode="decimal" min={def.min} max={def.max} step={def.step} aria-label={`${def.label} minimum`} placeholder="Min" value={range.min ?? ''} onChange={(e) => set({ min: num(e.target.value) })} />
            <span aria-hidden="true">–</span>
            <input className={inputClassName} type="number" inputMode="decimal" min={def.min} max={def.max} step={def.step} aria-label={`${def.label} maximum`} placeholder="Max" value={range.max ?? ''} onChange={(e) => set({ max: num(e.target.value) })} />
          </div>
        </fieldset>
      );
    }
    default:
      return null;
  }
}

/**
 * The filter bar: a toggle that opens the controls, and the active filters as
 * removable chips so what is applied is always visible. Changes apply
 * immediately (the table is server-driven and debounced per control).
 */
export function FilterPanel({ filters, values, onChange, onClear, activeCount, children, search, aside, inline, embedded, separateLegend, extraChips, onOpenChange }: FilterPanelProps) {
  const [open, setOpen] = useState(() => activeCount > 0);
  const controlsId = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const chips = useRef<HTMLUListElement>(null);
  /**
   * Keeps focus on the next or previous chip when the active button disappears.
   *
   * @param key - Filter to remove, or omitted to clear all filters.
   * @returns Nothing.
   */
  function removeFilter(key?: string) {
    const focused = document.activeElement;
    if (focused instanceof HTMLButtonElement && chips.current?.contains(focused)) {
      const buttons = Array.from(chips.current.querySelectorAll<HTMLButtonElement>('li:not(:last-child) > button'));
      const index = buttons.indexOf(focused);
      const neighbour = key === undefined ? null : buttons[index + 1] ?? buttons[index - 1];
      (neighbour ?? toggle.current)?.focus();
    }
    if (key === undefined) onClear();
    else onChange(key, undefined);
  }
  const columns = useContext(ColumnContext);
  const anchor = columns && !embedded && !separateLegend ? <span ref={columns.setToolbar} className={styles.columns} /> : null;
  /* Where the page's list buttons (Export CSV) are drawn: beside the column control, so the page heading stays one short line. */
  const toolSlot = useRef<HTMLSpanElement | null>(null);
  const setToolSlot = useCallback((element: HTMLSpanElement | null) => {
    if (toolSlot.current) listToolSlot.release(toolSlot.current);
    toolSlot.current = element;
    if (element) listToolSlot.claim(element);
  }, []);
  const listTools = embedded ? null : <span ref={setToolSlot} className={styles.tools} />;
  const tools = aside ? <div className={styles.aside}>{aside}{anchor}{listTools}</div> : <>{anchor}{listTools}</>;
  const choices = filters.filter((def) => def.type === 'multiselect');
  const fields = filters.filter((def) => def.type !== 'multiselect');
  const renderControl = (def: FilterDef) => (
    <FilterControl key={def.key} def={def} value={values[def.key]} onChange={(v) => onChange(def.key, v)} />
  );

  /* A list with a search box and no filters keeps the same toolbar card as every other list. */
  if (filters.length === 0) {
    return search || aside || inline ? (
      <div className={styles.panel}>
        <div className={styles.bar}>
          {search ? <div className={styles.search}>{search}</div> : null}
          {inline ? <div className={styles.inline}>{inline}</div> : null}
          {tools}
        </div>
      </div>
    ) : null;
  }

  return (
    <div className={embedded ? styles.embedded : styles.panel}>
      <div className={styles.bar}>
        {search ? <div className={styles.search}>{search}</div> : null}
        {inline ? <div className={styles.inline}>{inline}</div> : null}
        <Button
          ref={toggle}
          variant="secondary"
          className={styles.toggle}
          icon={<SlidersHorizontal size={16} aria-hidden="true" />}
          onClick={() => { setOpen(!open); onOpenChange?.(!open); }}
          aria-expanded={open}
          aria-controls={open ? controlsId : undefined}
          aria-label={activeCount ? `Filters, ${activeCount} applied` : 'Filters'}
        >
          {activeCount ? 'Filters, ' : 'Filters'}
          {activeCount ? (
            <span className={styles.count} aria-hidden="true">
              {activeCount} applied
            </span>
          ) : null}
        </Button>
        {tools}
      </div>
      {activeCount ? (
          <ul ref={chips} className={styles.chips} aria-label="Active filters">
            {extraChips?.map(chip => <li key={chip.key} className={styles.chipItem}><button type="button" className={styles.chip} aria-label={`Remove filter ${chip.label} ${typeof chip.value === 'number' ? '#' : ''}${chip.value}`} onClick={() => removeFilter(chip.key)}>
              <span className={styles.chipLabel}>{chip.label}</span>{' '}
              <span className={styles.chipValue}>{typeof chip.value === 'number' ? '#' : ''}{chip.value}</span><X size={14} aria-hidden="true" /></button></li>)}
            {filters
              .filter((def) => !isEmptyFilter(values[def.key]))
              .map((def) => (
                <ActiveChip key={def.key} def={def} value={values[def.key] as FilterValue} onRemove={() => removeFilter(def.key)} />
              ))}
            <li>
              <button type="button" className={styles.clearAll} onClick={() => removeFilter()}>
                Clear all
              </button>
            </li>
          </ul>
      ) : null}
      {open ? (
        <div id={controlsId} className={styles.controls} role="group" aria-label="Filters">
          {children || fields.length ? <div className={styles.grid}>{children}{fields.map(renderControl)}</div> : null}
          {choices.length ? <div className={styles.choiceGrid}>{choices.map(renderControl)}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

function ActiveChip({ def, value, onRemove }: { def: FilterDef; value: FilterValue; onRemove: () => void }) {
  const options = useOptions(def);
  const picked = usePickerLabel(def.type === 'picker' ? def.source : undefined, def.type === 'picker' && typeof value === 'string' ? value : undefined);
  const text = def.type === 'picker' ? picked : labelFor(def, value, options);
  return (
    <li className={styles.chipItem}>
      <button type="button" className={styles.chip} onClick={onRemove} aria-label={`Remove filter ${def.label} ${text}`} title={`${def.label}: ${text}`}>
        <span className={styles.chipLabel}>{def.label}</span>{' '}
        <span className={styles.chipValue}>{text}</span>
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  );
}
