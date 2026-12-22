import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Search, X } from 'lucide-react';
import { couponApi } from './api';
import type { CouponOption } from './api';
import type { ListResult } from '@/types';
import styles from './Coupons.module.css';

interface Props { kind: 'customers' | 'spaces' | 'bookings'; label: string; selected: number[]; onChange: (ids: number[]) => void; disabled?: boolean; single?: boolean; source?: string; error?: string; fetchOptions?: (params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) => Promise<ListResult<CouponOption> & { notice?: string }> }
/**
 * A searchable list of customers, spaces or bookings that keeps the chosen ids.
 *
 * @param props - What to search, the chosen ids and their change handler; `error` is the validation message
 *   shown under the button and announced as its description. The button then carries data-invalid, because
 *   a button has no aria-invalid state, so a form can still move focus to it.
 * @returns The button, the chosen items and, while open, the search panel.
 */
export function AsyncCheckboxPicker({ kind, label, selected, onChange, disabled, single = false, source = 'coupon', fetchOptions, error }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const errorId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const idsKey = [...selected].sort((a, b) => a - b).join(',');
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const fetch = fetchOptions || ((params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) => kind === 'bookings'
    ? Promise.reject(new Error('Booking option source is required'))
    : couponApi.options(kind, params, signal));
  const results = useQuery({ queryKey: [source, 'options', kind, query, page], queryFn: ({ signal }) => fetch({ search: query, page }, signal), enabled: open && search.trim() === query, staleTime: 30000 });
  const labels = useQuery({ queryKey: [source, 'selected-options', kind, idsKey], queryFn: ({ signal }) => fetch({ ids: idsKey }, signal), enabled: Boolean(idsKey), staleTime: 30000 });
  const waitingForSearch = search.trim() !== query;
  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  const toggle = (id: number) => { onChange(selected.includes(id) ? selected.filter((value) => value !== id) : single ? [id] : [...selected, id]); if (single) setOpen(false); };
  const names = new Map(labels.data?.rows.map((option) => [option.id, option.label]) || []);
  const triggerText = selected.length
    ? single ? names.get(selected[0] ?? 0) || `${kind === 'customers' ? 'Customer' : kind === 'bookings' ? 'Booking' : 'Space'} #${selected[0]}` : `${selected.length} selected`
    : single ? label : `Select ${kind}`;
  const pager = results.data?.pagination;
  return <div className={styles.picker} ref={root}>
    <span className={styles.pickerLabel}>{label}</span>
    <button type="button" ref={trigger} className={styles.pickerTrigger} aria-expanded={open} aria-controls={open ? panelId : undefined} data-invalid={error ? 'true' : undefined} aria-describedby={error ? errorId : undefined} disabled={disabled} onClick={() => setOpen(!open)}>
      <span>{triggerText}</span><ChevronDown size={18} aria-hidden="true" />
    </button>
    {error ? <p id={errorId} className={styles.error} role="alert">{error}</p> : null}
    {selected.length ? <div className={styles.chips} role="group" aria-label={`Selected ${kind}`}>{selected.map((id) => <span className={styles.chip} key={id}>{names.get(id) || `${kind === 'customers' ? 'Customer' : kind === 'bookings' ? 'Booking' : 'Space'} #${id}`}
      <button type="button" aria-label={`Remove ${kind === 'customers' ? 'customer' : kind === 'bookings' ? 'booking' : 'space'} ${id}`} disabled={disabled} onClick={() => toggle(id)}><X size={14} aria-hidden="true" /></button></span>)}</div> : null}
    {open ? <div id={panelId} className={styles.pickerPanel} role="group" aria-label={`${label} search and results`}>
      <label className={styles.pickerSearch}><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search {kind}</span>
        <input ref={searchRef} type="search" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${kind} on the server`} /></label>
      {waitingForSearch || results.isPending ? <p role="status" className={styles.hint}>Searching…</p> : null}
      {!waitingForSearch && results.error ? <p role="alert" className={styles.error}>Search is unavailable. <button type="button" onClick={() => void results.refetch()}>Try again</button></p> : null}
      {!waitingForSearch && results.data?.notice ? <p role="status" className={styles.hint}>{results.data.notice}</p> : null}
      {!waitingForSearch && results.data && results.data.rows.length === 0 ? <p role="status" className={styles.hint}>No matches. Try another name, number or location.</p> : null}
      {!waitingForSearch && results.data?.rows.length ? <div className={styles.options} role="group" aria-label={label}>
        {results.data.rows.map((option) => <label key={option.id} htmlFor={`${source}-${kind}-${option.id}`} className={styles.option}>
          <input id={`${source}-${kind}-${option.id}`} type="checkbox" checked={selected.includes(option.id)} onChange={() => toggle(option.id)} />
          <span className="visually-hidden">Select option</span>
          <span><strong>{option.label}</strong><small className={styles.hint}> #{option.id}{option.detail ? ` · ${option.detail}` : ''}</small></span>
        </label>)}
      </div> : null}
      {!waitingForSearch && pager && pager.total_pages > 1 ? <div className={styles.pickerPager}>
        <button type="button" disabled={pager.previous_page === null} onClick={() => pager.previous_page !== null && setPage(pager.previous_page)}>Previous</button>
        <span>{pager.page_label}</span>
        <button type="button" disabled={pager.next_page === null} onClick={() => pager.next_page !== null && setPage(pager.next_page)}>Next</button>
      </div> : null}
    </div> : null}
  </div>;
}
