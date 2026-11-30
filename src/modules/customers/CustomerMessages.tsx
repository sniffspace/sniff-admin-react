import { useState } from 'react';
import { SpaceTime } from '@/components/common/SpaceTime';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { Id } from '@/types';
import { Badge, Button } from '@/components/ui';
import { EmptyState, ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatWallClock } from '@/lib/format';
import { customerKeys, customersApi } from './api';
import type { MessageChannel } from './api';
import styles from './Customers.module.css';

const CHANNELS: { key: MessageChannel; label: string; hint: string }[] = [
  { key: 'email', label: 'Emails', hint: 'Every email the new system sent this person, with failures and the reason.' },
  { key: 'sms', label: 'Text messages', hint: 'Every text message the new system sent this person.' },
  { key: 'cron', label: 'Cron reminders', hint: 'Reminders the scheduled jobs (crons) recorded for this person: emails, texts and push notifications, by job and date.' },
];

/** What a customer was sent, newest first, one channel at a time, 25 per page. */
export function CustomerMessages({ customerId }: { customerId: Id }) {
  const [channel, setChannel] = useState<MessageChannel>('email');
  const query = useInfiniteQuery({
    queryKey: customerKeys.messages(customerId, channel),
    queryFn: ({ pageParam, signal }) => customersApi.messages(customerId, channel, pageParam, signal),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.next_before ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const active = CHANNELS.find((c) => c.key === channel)!;

  return (
    <div>
      <div className={styles.channels} role="tablist" aria-label="Message type">
        {CHANNELS.map((c) => (
          <button key={c.key} type="button" role="tab" aria-selected={c.key === channel} className={styles.channel} onClick={() => setChannel(c.key)}>
            {c.label}
          </button>
        ))}
      </div>
      <p className={styles.channelHint}>{active.hint} Primary times are Sydney time.</p>

      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      {query.isPending ? <PawLoader layout="section" label="Loading messages…" /> : null}
      {!query.isPending && !query.error && rows.length === 0 ? <EmptyState title={`No ${active.label.toLowerCase()} recorded`} message="Nothing has been recorded for this person yet." /> : null}

      {rows.length ? (
        <ul className={styles.messages}>
          {rows.map((m) => (
            <li key={`${channel}-${m.id}`} className={styles.message}>
              <div className={styles.messageHead}>
                <span className={styles.messageTitle}>{m.title}</span>
                {m.status === 'failed' ? <Badge tone="danger">Failed</Badge> : <Badge tone="success">Sent</Badge>}
              </div>
              <div className={styles.messageMeta}>
                <time>{m.at ? formatWallClock(m.at) : 'Time not recorded'}</time>
                <SpaceTime text={m.space_time} />
                {m.detail ? <span> · {m.detail}</span> : null}
              </div>
              {m.error ? <div className={styles.messageError}>Reason: {m.error}</div> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {query.hasNextPage ? (
        <div className={styles.more}>
          <Button variant="secondary" onClick={() => void query.fetchNextPage()} loading={query.isFetchingNextPage}>
            Show older
          </Button>
        </div>
      ) : null}
    </div>
  );
}
