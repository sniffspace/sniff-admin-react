import { ScrollArea } from '@/components/common/ScrollArea';
import { Timestamp } from '@/components/common/Timestamp';
import { useIdentityAccess } from '@/modules/identity';
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, selectClassName } from '@/components/ui';
import { Pagination } from '@/components/common/Pagination';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatDateTime, formatWallClock } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import type { HistoryChange, HistoryEntry, HistorySource } from './api';
import { ChangesTable } from './ChangesTable';
import { listPieces, textPieces, whole } from './reviewChanges';
import type { ReviewChange } from './reviewChanges';
import styles from './Spaces.module.css';

/* Written text is compared word by word, as in the review; a time, a price or a choice changes as one. */
const WRITTEN = /^(name|shortdesc|longdesc|address|suburb|escape_proof|accessinstructions|booking_instruction|review_text|\w+details)$/;

/**
 * Reads a logged change as the review shows one: both values, with what differs marked.
 *
 * @param change - The change from the space's log.
 * @returns The change for the table.
 */
function asChange(change: HistoryChange): ReviewChange {
  const { field: key, label, from_list: was, to_list: now } = change;
  if (was && now) return { key, label, list: true, ...listPieces(was, now) };
  const from = change.from ?? '';
  const to = change.to ?? '';
  return { key, label, ...(WRITTEN.test(key) ? textPieces(from, to) : { before: whole(from), after: whole(to) }) };
}

function Entry({ e, source }: { e: HistoryEntry; source: HistorySource }) {
  /* The app writes its log in UTC (shown in Sydney time); the old site wrote Sydney wall clock. */
  const when = e.when ? (source === 'app' ? formatDateTime(e.when) : formatWallClock(e.when)) : '';
  return (
    <li className={styles.entry}>
      <div className={styles.entryHead}>
        <strong>{e.action_label}</strong>
        <span className={styles.entryWho}>
          {e.who.role ? <Badge tone="neutral">{e.who.role}</Badge> : null}
          {e.who.id && e.who.role !== 'Admin' ? <Link to={`/customers/${e.who.id}`}>{e.who.name}</Link> : <span>{e.who.name}</span>}
        </span>
        <span className={styles.entryTime}><Timestamp value={e.when} className="text-muted">{when}</Timestamp></span>
      </div>
      {e.summary ? <p className={styles.entrySummary}>{e.summary}</p> : null}
      {e.changed_fields && <p className={styles.entrySummary}>Fields changed · {e.changed_fields}</p>}
      {e.changes.length ? (
        <div className={styles.changes}>
          <ChangesTable caption="What changed" changes={e.changes.map(asChange)} />
        </div>
      ) : null}
    </li>
  );
}

/** Everything that happened to a space, from the app's own log. */
export function SpaceHistory({ spaceId }: { spaceId: number }) {
  const [source, setSource] = useState<HistorySource>('app');
  const access = useIdentityAccess();
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const history = useQuery({
    enabled: !access.loading,
    queryKey: [...spaceKeys.history(spaceId, `${source}:${action}:${page}:${perPage}`), access.revealed],
    queryFn: ({ signal }) => spacesApi.history(spaceId, { source, page, per_page: perPage, action: action || undefined }, signal),
  });

  return (
    <div className={styles.stack}>
      <div className={styles.historyBar}>
        <div className={styles.sourceSwitch} role="group" aria-label="Log source">
          <button type="button" aria-pressed={source === 'app'} onClick={() => { setSource('app'); setAction(''); setPage(1); }}>Space activity</button>
          <button type="button" aria-pressed={source === 'old_site'} onClick={() => { setSource('old_site'); setAction(''); setPage(1); }}>Site entries</button>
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
      {!access.loading && history.data ? (
        <>
          {history.data.notice ? (
            <p className={styles.notice} role="status">
              {history.data.notice}
            </p>
          ) : null}
          <ScrollArea key={page} label="Space activity" footer={history.data.pagination && (
            <Pagination
              pagination={history.data.pagination}
              onPage={setPage}
              onPerPage={(n) => {
                setPerPage(n);
                setPage(1);
              }}
            />
          )}>
            {history.data.rows.length === 0 && !history.data.notice ? (
              <Card>
                <p className="text-muted">
                  {action ? 'No changes of this kind yet.' : 'Nothing has been logged for this space yet.'}
                </p>
              </Card>
            ) : (
              <ol className={styles.timeline}>
                {history.data.rows.map((e) => (
                  <Entry key={e.id} e={e} source={history.data.source} />
                ))}
              </ol>
            )}
          </ScrollArea>
        </>
      ) : null}
    </div>
  );
}
