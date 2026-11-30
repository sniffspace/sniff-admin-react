import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, Button, Card, selectClassName } from '@/components/ui';
import { Pagination } from '@/components/common/Pagination';
import { SpaceTime } from '@/components/common/SpaceTime';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatDateTime, formatWallClock } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { HistoryEntry, HistorySource } from './api';
import styles from './Spaces.module.css';

const ROLE_TONE: Record<string, 'info' | 'neutral' | 'warning'> = { Admin: 'warning', Host: 'info', Guest: 'neutral' };

function Entry({ e, source }: { e: HistoryEntry; source: HistorySource }) {
  /* The app writes its log in UTC (shown in Sydney time); the old site wrote Sydney wall clock. */
  const when = e.when ? (source === 'app' ? formatDateTime(e.when) : formatWallClock(e.when)) : '';
  return (
    <li className={styles.entry}>
      <div className={styles.entryHead}>
        <strong>{e.action_label}</strong>
        <span className={styles.entryWho}>
          {e.who.role ? <Badge tone={ROLE_TONE[e.who.role] ?? 'neutral'}>{e.who.role}</Badge> : null}
          {e.who.id && e.who.role !== 'Admin' ? <Link to={`/customers/${e.who.id}`}>{e.who.name}</Link> : <span>{e.who.name}</span>}
        </span>
        <span className={styles.entryTime}><time className="text-muted">{when}</time><SpaceTime text={e.when_space_time} /></span>
      </div>
      {e.summary ? <p className={styles.entrySummary}>{e.summary}</p> : null}
      {e.changes.length ? (
        <table className={styles.changes}>
          <caption className="visually-hidden">What changed</caption>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Before</th>
              <th scope="col" aria-label="to" />
              <th scope="col">After</th>
            </tr>
          </thead>
          <tbody>
            {e.changes.map((c) => (
              <tr key={c.field}>
                <th scope="row">{c.label}</th>
                <td>{c.from === null ? <span className="text-muted">—</span> : c.from || <span className="text-muted">empty</span>}<SpaceTime text={c.from_space_time} /></td>
                <td aria-hidden="true">
                  <ArrowRight size={14} />
                </td>
                <td>{c.to === null ? <span className="text-muted">—</span> : c.to || <span className="text-muted">empty</span>}<SpaceTime text={c.to_space_time} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </li>
  );
}

/** Everything that happened to a space: the app's log, and on request the old site's. */
export function SpaceHistory({ spaceId }: { spaceId: number }) {
  const [source, setSource] = useState<HistorySource>('app');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const history = useQuery({
    queryKey: spaceKeys.history(spaceId, `${source}:${action}:${page}:${perPage}`),
    queryFn: ({ signal }) => spacesApi.history(spaceId, { source, page, per_page: perPage, action: source === 'app' ? action || undefined : undefined }, signal),
  });

  const choose = (next: HistorySource) => {
    setSource(next);
    setPage(1);
  };

  return (
    <div className={styles.stack}>
      <div className={styles.historyBar}>
        <div className={styles.segmented} role="radiogroup" aria-label="Which log">
          <button type="button" role="radio" aria-checked={source === 'app'} className={styles.segment} onClick={() => choose('app')}>
            Space log
          </button>
          <button type="button" role="radio" aria-checked={source === 'old_site'} className={styles.segment} onClick={() => choose('old_site')}>
            Old site log
          </button>
        </div>
        {source === 'app' && history.data ? (
          <label className={styles.inlineSelect}>
            <span>Kind of change</span>
            <select
              className={selectClassName}
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All changes</option>
              {history.data.actions.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {history.error ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : null}
      {!history.data && !history.error ? <PawLoader layout="section" label="Loading the history…" /> : null}
      {history.data ? (
        <>
          {history.data.notice ? (
            <p className={styles.notice} role="status">
              {history.data.notice}
            </p>
          ) : null}
          {history.data.rows.length === 0 && !history.data.notice ? (
            <Card>
              <p className="text-muted">
                {source === 'app' ? (action ? 'No changes of this kind yet.' : 'Nothing has been logged for this space yet.') : 'The old site logged nothing under this space.'}
              </p>
            </Card>
          ) : (
            <ol className={styles.timeline}>
              {history.data.rows.map((e) => (
                <Entry key={e.id} e={e} source={history.data.source} />
              ))}
            </ol>
          )}
          {source === 'app' && history.data.total ? (
            <Pagination
              page={page}
              perPage={perPage}
              total={history.data.total}
              totalPages={history.data.total_pages ?? 1}
              onPage={setPage}
              onPerPage={(n) => {
                setPerPage(n);
                setPage(1);
              }}
            />
          ) : null}
          {source === 'old_site' && (page > 1 || history.data.has_more) ? (
            <div className={styles.pager}>
              <Button size="sm" variant="secondary" icon={<ChevronLeft size={14} aria-hidden="true" />} disabled={page === 1} onClick={() => setPage(page - 1)}>
                Newer
              </Button>
              <span className="text-muted">Page {page}</span>
              <Button size="sm" variant="secondary" iconRight={<ChevronRight size={14} aria-hidden="true" />} disabled={!history.data.has_more} onClick={() => setPage(page + 1)}>
                Older
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
