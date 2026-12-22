import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye } from 'lucide-react';
import type { ColumnDef, FilterDef, RowActionDef } from '@/types';
import { Badge, Button, Card, PageHead } from '@/components/ui';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { SearchInput } from '@/components/common/SearchInput';
import { ServerTable } from '@/components/common/ServerTable';
import { RowLegend } from '@/components/common/RowLegend';
import { Timestamp } from '@/components/common/Timestamp';
import { IdentityAccessBar } from '@/modules/identity';
import { useServerTable } from '@/hooks/useServerTable';
import { knownStatus } from '@/lib/format';
import { ApiError, saveFile } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import { useAuth } from '@/context/useAuth';

import { logApi, logKeys } from './api';
import type { LogRow } from './api';
import { AboutCell } from './AboutCell';
import styles from './Logs.module.css';

/* How often the screen asks again while Node is still counting the log. */
const COUNTING_RETRY_MS = 2000;

/* The log can only be ordered by the two columns an index covers: the day and the id. */
const TABLE = {
  sortable: ['created_date', 'id'] as const,
  defaultSort: 'created_date',
  defaultOrder: 'desc' as const,
  cursorParam: 'after',
  maxPage: 2_147_483_647,
  filterKeys: ['day', 'log_id', 'user_id', 'log_type', 'job_id', 'user_type'],
};

/** Renders the site log, its server-provided navigation and the recorded outcome of each entry.
 * @returns {JSX.Element} The activity log.
 */
export default function LogsPage() {
  useEffect(() => {
    document.title = 'Activity logs · SniffSpace Admin';
  }, []);
  const table = useServerTable(TABLE);
  const location = useLocation();
  const { can, user } = useAuth();
  const [filtersOpen, setFiltersOpen] = useState(table.hasActiveFilters);
  const [exporting, setExporting] = useState(false);
  const download = useRef<AbortController | null>(null);
  const [continuation, setContinuation] = useState<{ key: string; token: string } | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('sniff-log-export-part') || 'null'); } catch { return null; }
  });
  useEffect(() => () => download.current?.abort(), []);

  /* The server names the window "from"/"to"; the date filter names it "day". */
  const params = useMemo(() => {
    const out: Record<string, string | number | string[]> = {};
    for (const [key, value] of Object.entries(table.queryParams)) {
      if (key === 'day_from') out.from = value as string;
      else if (key === 'day_to') out.to = value as string;
      else out[key] = value;
    }
    if (table.pageCursor) out.after = table.pageCursor;
    return out;
  }, [table.queryParams, table.pageCursor]);

  const list = useQuery({
    queryKey: logKeys.list(JSON.stringify(params)),
    queryFn: ({ signal }) => logApi.list(params, signal),
    /* A numbered page asked for while the log is still being counted is asked for again, not shown as a failure. */
    retry: (failures, error) => error instanceof ApiError && error.type === 'log_counting' && failures < 15,
    retryDelay: COUNTING_RETRY_MS,
    /* The first page answers at once without its total; the total and the page numbers follow. */
    refetchInterval: (query) => (query.state.data?.counting ? COUNTING_RETRY_MS : false),
  });

  /* The type list is only offered where an index bounds the read, so it follows the same window. */
  const typeParams = {
    from: params.from as string | undefined,
    to: params.to as string | undefined,
    user_id: params.user_id as string | undefined,
  };
  const types = useQuery({
    queryKey: logKeys.types(JSON.stringify(typeParams)),
    queryFn: ({ signal }) => logApi.types(typeParams, signal),
    staleTime: 60_000,
    enabled: filtersOpen,
    retry: false,
  });

  const filters: FilterDef[] = [
    { key: 'day', label: 'Days', type: 'daterange' },
    { key: 'log_id', label: 'Entry number', type: 'id' },
    { key: 'user_id', label: 'User ID', type: 'id' },
    {
      key: 'log_type',
      label: 'Type',
      type: 'suggest',
      maxLength: 120,
      placeholder: 'Select or enter a type',
      options: types.data?.rows ?? [],
    },
    { key: 'job_id', label: 'Record number', type: 'id' },
    { key: 'user_type', label: 'User type', type: 'suggest', options: types.data?.user_types ?? [], maxLength: 255, placeholder: 'Select or enter a user type' },
  ];

  const columns: ColumnDef<LogRow>[] = [
    {
      key: 'when',
      label: 'When',
      sortable: true,
      sortKey: 'created_date',
      width: '172px',
      render: (r) => r.when ? <Timestamp value={r.when} wall stack /> : '—',
    },
    {
      key: 'kind',
      label: 'Type',
      width: '190px',
      render: (r) => {
        const status = knownStatus(r.status, 'Recorded');
        return (
          <span className={styles.kind}>
            <Badge tone={status.tone}>{status.label}</Badge>
            <small title={r.kind || r.family_label}>{r.kind || r.family_label}</small>
          </span>
        );
      },
    },
    {
      key: 'summary',
      label: 'What happened',
      render: (r) => (
        <span className={styles.summary}>
          <Link to={`/system/logs/${r.id}`} state={{ logQuery: location.search }} className={styles.link}>
            {r.summary || 'No description recorded'}
          </Link>
          {r.changed ? <small>Changed: {r.changed}</small> : null}
        </span>
      ),
    },
    {
      key: 'who',
      label: 'Who',
      render: (r) => (
        <span className={styles.who}>
          {r.who.id ? (
            <Link to={r.who.href ?? `/customers/${r.who.id}`} className={styles.link}>
              {r.who.label ?? (r.who.name || `Customer #${r.who.id}`)}
            </Link>
          ) : (
            r.who.label ?? (r.who.name || 'The system')
          )}
          {r.who.role ? <small>{r.who.role}</small> : null}
        </span>
      ),
    },
    /* One column says what the entry is about - the space, dog or booking by name - in place of the
       bare record number, the mostly empty space name and the entry number (owner, 7 Dec 2026). */
    { key: 'about', label: 'About', render: (r) => <AboutCell about={r.about} fallback={r.space_name} /> },
  ];

  /* Every admin list offers its row actions in the same place; the log is read-only, so Open is the one. */
  const rowActions: RowActionDef<LogRow>[] = [
    { key: 'open', label: 'View activity log', icon: <Eye size={16} aria-hidden="true" />, to: (r) => `/system/logs/${r.id}` },
  ];

  const data = list.data;
  const navigate = (page: number) => {
    if (!data || page === data.page) return;
    /* A counted list is reached by its page number alone; only a search still being walked carries a position. */
    const token = data.snapshot ?? (page === 1 ? data.first_cursor :
      page === data.pagination.next_page ? data.cursor : data.previous_cursor);
    table.setPage(page, token ?? undefined);
  };
  const exportParams = { ...params };
  delete exportParams.after;
  delete exportParams.page;
  delete exportParams.per_page;
  const exportKey = JSON.stringify([user?.id, data?.selection_key]);
  const nextPart = continuation?.key === exportKey ? continuation.token : null;
  const exportCsv = async (restart = false) => {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setExporting(true);
    try {
      const snapshot = data?.snapshot ?? data?.first_cursor;
      const { blob, filename } = await logApi.exportCsv({
        ...exportParams, ...(nextPart && !restart ? { after: nextPart } : snapshot ? { snapshot } : {}),
      }, controller.signal);
      const tail = await blob.slice(-9000).text();
      const token = /(?:^|\r\n)"# continuation","([a-zA-Z0-9_.-]+)"\r\n$/.exec(tail)?.[1];
      saveFile(blob, filename);
      const saved = token ? { key: exportKey, token } : null;
      setContinuation(saved);
      try {
        if (saved) sessionStorage.setItem('sniff-log-export-part', JSON.stringify(saved));
        else sessionStorage.removeItem('sniff-log-export-part');
      } catch { /* A private browser can still continue the download while this page stays open. */ }
      toast.success(token ? 'Export part downloaded' : 'Export complete', token ? 'Download the next part to continue this selection.' : filename);
    } catch (error) {
      if (!controller.signal.aborted) toast.error('Export failed', error instanceof Error ? error.message : 'The file could not be made.');
    } finally {
      download.current = null;
      if (!controller.signal.aborted) setExporting(false);
    }
  };
  const searched = data?.searched;

  return (
    <>
      <PageHead
        title="Activity logs"
        subtitle="Investigate an event, follow a request or compare recorded changes."
        crumbs={[{ label: 'System' }, { label: 'Activity logs' }]}
        actions={
          can('logs.view') ? (
            <ListTool>
            {nextPart ? <Button variant="secondary" disabled={exporting || !data} onClick={() => void exportCsv(true)}>Start new export</Button> : null}
            <Button variant="secondary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void exportCsv()} loading={exporting} disabled={!data || list.isFetching}>
              {nextPart ? 'Download next part' : 'Export CSV'}
            </Button>
            </ListTool>
          ) : undefined
        }
      />
      <IdentityAccessBar />
      {list.isPending ? <div className={styles.scopeLoading} aria-hidden="true" /> : data?.scope ? (
        <p className={styles.window}>
          Showing <strong>{data.scope}</strong> <span>Sydney time</span>
        </p>
      ) : null}
      {data?.counting_notice ? <p className={styles.notice} role="status">{data.counting_notice}</p> : null}
      {searched ? <p className={styles.searched} role="status">{searched.message}</p> : null}
      {list.isError && (table.params.page > 1 || table.pageCursor) ? (
        <Button variant="secondary" onClick={() => table.setPage(1)}>Restart from the first page</Button>
      ) : null}
      {list.data?.notice ? (
        <p className={styles.notice} role="status">
          {list.data.notice}
        </p>
      ) : null}
      {types.isError && filtersOpen && <p className={styles.notice} role="status">Suggestions are unavailable. You can still enter a type.</p>}
      {types.data?.notice && filtersOpen ? (
        <p className={styles.notice}>{types.data.notice}</p>
      ) : null}
      {/* The same breathing room every other list leaves between its filter bar and its table. */}
      <div className={styles.filters}>
      <FilterPanel
        filters={filters}
        values={table.params.filters}
        onChange={table.setFilter}
        onClear={table.clearFilters}
        activeCount={table.activeFilterCount}
        onOpenChange={setFiltersOpen}
        search={
          <SearchInput
            value={table.search}
            onChange={table.setSearch}
            label="Search the log"
            maxLength={120}
            placeholder="Description, type, name or #number"
          />
        }
        aside={data?.row_key?.length ? <RowLegend items={data.row_key} /> : undefined}
      />
      </div>
      <Card flush>
        <ServerTable<LogRow>
          columns={columns}
          result={data}
          isLoading={list.isPending}
          isFetching={list.isFetching}
          error={list.error}
          onRetry={() => void list.refetch()}
          sortBy={table.params.sort}
          sortOrder={table.params.order}
          onSort={table.sort}
          onPage={navigate}
          onPerPage={table.setPerPage}
          rowActions={rowActions}
          rowTone={(r) => knownStatus(r.status, 'Recorded').tone}
          emptyTitle={data?.has_more ? "No matches in this part" : "No log entries found"}
          emptyMessage={data?.has_more ? "Use Next page to continue this search." : "Try other days, another person, or a different type."}
          hasActiveFilters={table.hasActiveFilters || Boolean(table.params.search)}
        />
      </Card>
    </>
  );
}
