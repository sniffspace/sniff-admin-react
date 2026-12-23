import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ArrowUpRight, ChevronLeft, ChevronRight, Locate, MapPin, Search, X } from 'lucide-react';
import { Card, selectClassName } from '@/components/ui';
import { ContentSkeleton, ErrorState } from '@/components/common/States';
import { ScrollArea } from '@/components/common/ScrollArea';
import { useIdentityAccess } from '@/modules/identity';
import type { ServerPagination } from '@/types';
import { dashboardApi, type MapRecord, type MapRequest, type SummaryQuery, type VenuePin } from './api';
import { GoogleActivityMap } from './GoogleActivityMap';
import { MapSkeleton } from './MapSkeleton';
import styles from './Dashboard.module.css';

const emptyPins: VenuePin[] = [];

/** Renders the exact range and destinations supplied for the compact location list. */
function RecordPages({ paging, change }: { paging: ServerPagination; change: (page: number, size: number) => void }) {
  return <nav className={styles.mapPages} aria-label="Map record pages">
    <span aria-live="polite">{paging.summary}</span>
    <label>Per page <select className={selectClassName} value={paging.per_page} onChange={e => change(1, Number(e.target.value))}>
      {paging.per_page_options.map(size => <option key={size} value={size}>{size}</option>)}</select></label>
    <button type="button" aria-label="Previous map records" disabled={paging.previous_page === null}
      onClick={() => paging.previous_page !== null && change(paging.previous_page, paging.per_page)}><ChevronLeft size={16} /></button>
    <button type="button" aria-label="Next map records" disabled={paging.next_page === null}
      onClick={() => paging.next_page !== null && change(paging.next_page, paging.per_page)}><ChevronRight size={16} /></button>
  </nav>;
}

/** Displays one record's address from Node, including its source when the access window is open. */
function RecordDetail({ row, revealed }: { row: MapRecord; revealed: boolean }) {
  return <>
    <p className={styles.recordMeta}>{row.detail}</p>
    <dl className={styles.popAddress}><dt>{revealed ? row.address_label : 'Locality'}</dt>
      <dd>{revealed ? row.address || 'Street address not recorded' : row.locality || 'Locality not recorded'}</dd></dl>
    {row.pin_id === null && <p className={styles.recordMeta}>No saved coordinates</p>}
    <Link className={styles.openRecord} to={row.href}>{row.action}<ArrowUpRight size={15} aria-hidden="true" /></Link>
  </>;
}

/** Keeps filters, private data and the current map selection in the same reporting scope. */
export default function ActivityMap({ filters }: { filters: SummaryQuery }) {
  const { revealed, loading } = useIdentityAccess();
  if (loading) return <div className={styles.mapSection}><Card title="Space locations"><MapSkeleton /></Card></div>;
  const scopeKey = [filters.state, revealed].join('|');
  return <MapWorkspace key={scopeKey} filters={filters} revealed={revealed} />;
}

/** Connects each saved location to its permitted, server-paginated records. */
function MapWorkspace({ filters, revealed }: { filters: SummaryQuery; revealed: boolean }) {
  const [params, setParams] = useSearchParams();
  const legacyLayer = params.has('map_layer');
  useEffect(() => {
    if (legacyLayer) setParams(previous => {
      const next = new URLSearchParams(previous); next.delete('map_layer'); return next;
    }, { replace: true, preventScrollReset: true });
  }, [legacyLayer, setParams]);
  const [selection, setSelection] = useState<Partial<MapRequest>>({});
  const [typed, setTyped] = useState('');
  const [pickedRow, setPickedRow] = useState<MapRecord>();
  const [pickedPin, setPickedPin] = useState<VenuePin>();
  const [reset, setReset] = useState(0);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const popupHeading = useRef<HTMLHeadingElement>(null);
  const args: MapRequest = { state: filters.state, ...selection, page: selection.page ?? 1, per_page: selection.per_page ?? 10 };
  const query = useQuery({ queryKey: ['dashboard-map-records', args, revealed],
    queryFn: ({ signal }) => dashboardApi.records(args, signal), placeholderData: previous => previous, staleTime: 30_000, gcTime: 0 });
  const data = query.data;
  const ready = Boolean(data && !query.isPlaceholderData && !query.isError);
  const hasAccess = data?.layer === 'spaces';
  const pins = hasAccess && !selection.unlocated && !query.isError ? data?.pins ?? emptyPins : emptyPins;
  const selected = pickedPin ?? (ready ? data?.selected ?? undefined : undefined);
  const single = pickedRow ?? (ready && selected?.count === 1 ? data?.rows[0] : undefined);
  const open = Boolean(pickedRow || selected);
  const clear = useCallback(() => {
    setPickedPin(undefined); setPickedRow(undefined); setTyped('');
    setSelection(old => ({ per_page: old.per_page, page: 1 })); setReset(value => value + 1);
  }, []);
  const close = useCallback(() => { clear(); requestAnimationFrame(() => opener.current?.focus({ preventScroll: true })); }, [clear]);
  const choose = (pin?: VenuePin, row?: MapRecord) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPickedPin(pin); setPickedRow(row);
    if (pin && selection.pin !== pin.id) {
      setTyped(''); setSelection(old => ({ per_page: old.per_page, pin: pin.id, page: 1 }));
    }
  };
  useEffect(() => {
    if (!open) return;
    popupHeading.current?.focus({ preventScroll: true });
    popupHeading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open, selected?.id, pickedRow?.id]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && popupHeading.current?.closest('section')?.contains(document.activeElement)) close();
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [open, close]);
  return <div className={styles.mapSection}><Card title="Space locations" description={ready ? data?.scope : undefined}>
    {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
    {!data && !query.isError && <MapSkeleton />}
    {ready && !hasAccess && <p className={styles.mapNotice}>Your role does not include space locations.</p>}
    {data && hasAccess && !query.isError && <>
      <div className={styles.mapTools}>
        <p aria-live="polite">{ready ? data?.coverage : 'Loading map records…'}</p>
        <div>{Boolean(data?.missing) && <button type="button" className={styles.missingButton} aria-pressed={Boolean(selection.unlocated)}
          onClick={() => { clear(); if (!selection.unlocated) setSelection(old => ({ ...old, unlocated: '1' })); }}>{data?.missing_label}</button>}
          <button type="button" className={styles.fitMap} onClick={clear}><Locate size={15} aria-hidden="true" />All locations</button></div>
      </div>
      <div className={styles.venueBody}>
        <GoogleActivityMap pins={pins} bounds={data?.bounds} selection={selected} reset={reset} onSelect={pin => choose(pin)}>
          {open && <section aria-label="Map details" className={styles.venuePopup}>
            <div className={styles.popHeader}><MapPin size={19} aria-hidden="true" />
              <h3 ref={popupHeading} tabIndex={-1}>{single?.title ?? selected?.label}</h3>
              <button type="button" onClick={close} aria-label="Close map details"><X size={17} /></button></div>
            {single ? <RecordDetail row={single} revealed={revealed && data?.identity_revealed === true} /> : <>
              <p className={styles.recordMeta}>{selected?.locality} · {selected?.summary}</p>
              {!ready ? <ContentSkeleton shape="records" label="Loading records at this pin…" /> : <ul className={styles.popupRows}>
                {data?.preview_rows?.map(row => <li key={row.id}><button type="button" onClick={() => setPickedRow(row)}>
                  <span>{row.title}</span><ChevronRight size={15} aria-hidden="true" /></button></li>)}</ul>}
              <button type="button" className={styles.openRecord} onClick={() => {
                listHeading.current?.focus(); listHeading.current?.scrollIntoView({ block: 'nearest' });
              }}>View records at this pin<ChevronRight size={15} aria-hidden="true" /></button>
            </>}
          </section>}
          {!open && ready && pins.length === 0 && <div className={styles.noPins}><p>{data?.empty_message || 'No mapped records for these filters.'}</p>

          </div>}
        </GoogleActivityMap>
        <aside className={styles.venueList} aria-label="Map records"><h3 ref={listHeading} tabIndex={-1}>
          {selected ? 'At this pin' : selection.unlocated ? 'Without coordinates' : 'Spaces'}</h3>
          <form noValidate className={styles.recordSearch} role="search" aria-label="Search map records" onSubmit={e => {
            e.preventDefault(); setPickedRow(undefined); setSelection(old => ({ ...old, search: typed.trim() || undefined, page: 1 }));
          }}><input aria-label="Search records" type="search" placeholder="Search records" maxLength={100} value={typed} onChange={e => setTyped(e.target.value)} />
            <button type="submit" aria-label="Search records"><Search size={17} /></button></form>
          <ScrollArea label="Location record list" secondary footer={ready && data?.pagination ? <RecordPages paging={data.pagination}
            change={(page, per_page) => setSelection(old => ({ ...old, page, per_page }))} /> : undefined}>
            {!ready ? <ContentSkeleton shape="records" label="Loading records…" /> : data?.rows.length ? <ul className={styles.venueRows}>
              {data.rows.map(row => <li key={row.id}><button type="button" onClick={() => choose(pins.find(pin => pin.id === row.pin_id), row)}>
                <span><strong>{row.title}</strong><small>{row.locality || row.detail}</small></span>
                <ChevronRight size={16} aria-hidden="true" /></button></li>)}</ul> : <p className={styles.mapNotice}>No records match this selection.</p>}
          </ScrollArea>
        </aside>
      </div>
    </>}
  </Card></div>;
}
