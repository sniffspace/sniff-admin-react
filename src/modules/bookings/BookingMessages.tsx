import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { SpaceTime } from '@/components/common/SpaceTime';
import { formatDateTime } from '@/lib/format';
import { bookingsApi } from './api';
import styles from './Bookings.module.css';

/** Reads the booking transcript in pages when the admin opens it. */
export function BookingMessages({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const messages = useInfiniteQuery({
    queryKey: ['bookings', 'messages', id], initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => bookingsApi.messages(id, pageParam, signal),
    getNextPageParam: page => page.next_before_id ?? undefined, enabled: open,
  });
  if (!open) return <Button variant="secondary" onClick={() => setOpen(true)}>View messages</Button>;
  const rows = messages.data?.pages.flatMap(page => page.rows) ?? [];
  return <div aria-label="Messages">
    {messages.isPending ? <p role="status">Loading messages…</p> : null}
    {rows.length ? <ol className={styles.plainList}>
      {rows.map(m => <li key={m.id}><strong>{m.sender}</strong> <small>{formatDateTime(m.sent_at)}</small><SpaceTime text={m.sent_space_time} />
        <p>{m.deleted_at ? 'This message was deleted.' : m.text}</p>
        {!m.deleted_at && /^https?:\/\//i.test(m.image) ? <a href={m.image} target="_blank" rel="noreferrer">View attachment</a> : null}</li>)}
    </ol> : !messages.isPending && !messages.error ? <p>No messages recorded.</p> : null}
    {messages.error ? <ErrorState compact error={messages.error} onRetry={() => void (messages.isFetchNextPageError ? messages.fetchNextPage() : messages.refetch())} /> : null}
    {messages.hasNextPage && !messages.error ? <Button variant="secondary" loading={messages.isFetchingNextPage} onClick={() => void messages.fetchNextPage({ cancelRefetch: false })}>Load more messages</Button> : null}
  </div>;
}
