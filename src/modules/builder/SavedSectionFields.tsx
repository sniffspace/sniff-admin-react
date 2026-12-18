import { BuilderLoading } from './BuilderLoading';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui';
import { builderApi } from './api';
import styles from './BlockFields.module.css';

type Props = { value: string; change: (key: string) => void; disabled?: boolean };

/** Selects a published Saved section by its name, including entries beyond the first result page. */
export function SavedSectionFields({ value, change, disabled = false }: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['saved-section-picker', search, page],
    queryFn: ({ signal }) => builderApi.savedSections(search, page, signal),
  });
  const rows = list.data?.rows ?? [];
  return (
    <fieldset className={styles.form} disabled={disabled}>
      <legend className="visually-hidden">Saved section</legend>
      <label className={styles.field}>
        Find a saved section
        <input
          type="search"
          maxLength={100}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </label>
      <label className={styles.field}>
        Section to display
        <select value={value} onChange={(event) => change(event.target.value)}>
          <option value="">Choose a saved section</option>
          {value && !rows.some((row) => row.key === value) && <option value={value}>{value}</option>}
          {rows.map((row) => (
            <option key={row.key} value={row.key} disabled={!row.live_version}>
              {row.name}
              {!row.live_version ? ' (unpublished)' : ''}
            </option>
          ))}
        </select>
      </label>
      {list.isPending && <BuilderLoading label="Loading saved sections…" collection />}
      {list.error && (
        <p role="alert">
          {list.error.message} <Button size="sm" variant="ghost" onClick={() => void list.refetch()}>Try again</Button>
        </p>
      )}
      {list.data && !rows.length && <p>No matching saved sections.</p>}
      {list.data && list.data.total_pages > 1 && (
        <div className={styles.pager}>
          <Button size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {list.data.total_pages}
          </span>
          <Button size="sm" disabled={page >= list.data.total_pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </fieldset>
  );
}
