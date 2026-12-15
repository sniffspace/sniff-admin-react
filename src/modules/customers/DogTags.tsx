import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { ErrorState, ContentSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui';
import { dogsApi, dogKeys } from '@/modules/dogs/api';
import { formatNumber } from '@/lib/format';
import type { UserOverviewRow } from './api';
import css from './UserDirectory.module.css';

/**
 * Keeps a large household on one row and loads its directory only on request.
 * @param props - The authorised two-dog preview and the owner's display name.
 * @returns Up to two profile tags, the remainder count and an optional directory.
 */
export function DogTags({ row, name }: { row: UserOverviewRow; name: string }) {
  const [open, setOpen] = useState(false);
  const preview = row.dogs?.slice(0, 2) ?? [];
  const more = (row.dog_count ?? preview.length) - preview.length;
  if (!preview.length && !more) return '—';
  return (
    <div className={css.tags}>
      {preview.map(dog => (
        <Link to={`/dogs/${dog.id}`} key={dog.id} title={dog.name || undefined}>{dog.name || `Dog ${dog.dogid ?? dog.id}`}</Link>
      ))}
      {more > 0 && <button type="button" aria-haspopup="dialog" aria-label={`${more} more dogs for ${name}`} onClick={() => setOpen(true)}>
        +{formatNumber(more)} more
      </button>}
      {open && <Modal open title={`Dogs · ${name}`} size="sm" onClose={() => setOpen(false)}>
        <OwnerDogs owner={row.id} />
      </Modal>}
    </div>
  );
}

/**
 * Paginates through an owner's dogs using the same server rules as the Dogs screen.
 * @param props - The selected user ID.
 * @returns A searchable, keyboard-accessible set of profile links.
 */
function OwnerDogs({ owner }: { owner: number }) {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);
  const query = { owner_id: owner, page, per_page: 10, sort: 'id', order: 'desc', ...(search && { search }) };
  const list = useQuery({
    queryKey: dogKeys.list(JSON.stringify(query)),
    queryFn: ({ signal }) => dogsApi.list(query, signal),
    retry: false,
  });
  return (
    <div className={css.ownerDogs}>
      <SearchInput label="Search dogs" placeholder="Search dogs…" value={input} onChange={setInput} />
      {list.isPending || input.trim() !== search ? <ContentSkeleton label="Loading dogs" shape="records" />
        : list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        : list.data && <>
          <p role="status">{list.data.total ? `${formatNumber(list.data.total)} ${list.data.total === 1 ? 'dog' : 'dogs'}` : 'No dogs match this search.'}</p>
          <div className={css.profiles}>
            {list.data.rows.map(dog => (
              <Link key={dog.id} to={`/dogs/${dog.id}`}><strong>{dog.name || 'Dog'}</strong> <span>#{dog.dogid || dog.id}</span></Link>
            ))}
          </div>
          {(page > 1 || list.data.total_pages > 1) && <div className={css.previewPages}>
            <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {list.data.total_pages}</span>
            <Button size="sm" disabled={page >= list.data.total_pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>}
        </>}
      <Link to={`/dogs?owner_id=${owner}`}>Open in Dogs</Link>
    </div>
  );
}
