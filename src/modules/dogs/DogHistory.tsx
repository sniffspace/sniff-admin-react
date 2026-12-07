import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui';
import { ServerTable } from '@/components/common/ServerTable';
import { Timestamp } from '@/components/common/Timestamp';
import { useIdentityAccess } from '@/modules/identity';
import { dogsApi, type DogEvent } from './api';
import type { ColumnDef } from '@/types';

const columns: ColumnDef<DogEvent>[] = [
  { key: 'when', label: 'When', render: row => <Timestamp value={row.when} /> },
  { key: 'action', label: 'Activity', render: row => <><strong>{row.action}</strong>{row.summary && <p>{row.summary}</p>}</> },
  { key: 'actor', label: 'Recorded by' },
  { key: 'changed', label: 'Fields changed', render: row => row.changed.length ? row.changed.join(', ') : '—' },
];

/** Displays recorded events for the selected dog, a single server page at a time. */
export function DogHistory({ id }: { id: number }) {
  const [page, setPage] = useState(1), [size, setSize] = useState(25);
  const access = useIdentityAccess();
  const result = useQuery({ queryKey: ['dogs', 'history', id, page, size, access.revealed],
    queryFn: ({ signal }) => dogsApi.history(id, page, size, signal), enabled: !access.loading });
  return <Card title="Dog activity" flush>
    <ServerTable columns={columns} result={access.loading ? undefined : result.data} error={result.error}
      isFetching={result.isFetching} isLoading={access.loading || result.isPending} onRetry={() => void result.refetch()}
      onPage={setPage} onPerPage={n => { setSize(n); setPage(1); }} emptyTitle="No activity recorded for this dog" />
  </Card>;
}
