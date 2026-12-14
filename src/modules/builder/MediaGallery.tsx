import { createContext, useContext, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import styles from './DesignTools.module.css';

export interface MediaPicture {
  id: number;
  url: string;
  width: number;
  height: number;
  title: string;
  alt_text: string;
}
export const MediaRights = createContext({ edit: false, publish: false });

/** Shows searchable media, edits accessible descriptions and restores files previously moved to the bin. */
export function MediaGallery({ choose }: { choose?: (picture: MediaPicture) => void }) {
  const rights = useContext(MediaRights),
    cache = useQueryClient();
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [bin, setBin] = useState(false);
  const [active, setActive] = useState<MediaPicture | null>(null),
    [confirm, setConfirm] = useState<MediaPicture | null>(null);
  const [note, setNote] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const list = useQuery({
    queryKey: ['builder-picture-library', search, page, bin],
    queryFn: ({ signal }) =>
      http.get<{ rows: MediaPicture[]; total: number; total_pages: number }>('/builder/media', {
        params: {
          page,
          per_page: 12,
          type: 'picture',
          state: bin ? 'hidden' : 'active',
          ...(search ? { search } : {}),
          sort: 'uploaded_date',
          order: 'desc',
        },
        signal,
      }),
  });
  const save = async (pic: MediaPicture, action: 'edit' | 'hide' | 'show') => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const path = '/builder/media/' + pic.id;
      if (action === 'edit')
        await http.put(path, { title: pic.title.trim(), alt_text: pic.alt_text.trim() }, { quiet: true });
      else await http.post(path + '/' + action, {}, { quiet: true });
      if (action !== 'edit' && list.data?.rows.length === 1 && page > 1) setPage(page - 1);
      await cache.invalidateQueries({ queryKey: ['builder-picture-library'] });
      setConfirm(null);
      setActive(null);
      setNote(
        action === 'edit'
          ? 'Picture details saved.'
          : action === 'hide'
            ? 'Picture moved to the bin.'
            : 'Picture restored.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The picture could not be updated.');
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };
  return (
    <div className={styles.mediaGallery}>
      <div className={styles.templateToolbar}>
        <label>
          Search pictures
          <input
            type="search"
            maxLength={80}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {rights.publish && (
          <button
            type="button"
            aria-pressed={bin}
            onClick={() => {
              setBin(!bin);
              setPage(1);
              setActive(null);
              setConfirm(null);
              setError('');
              setNote('');
            }}
          >
            {bin ? 'Back to pictures' : 'Show bin'}
          </button>
        )}
      </div>
      {note && <p role="status">{note}</p>}
      {(error || list.error) && <p role="alert">{error || list.error?.message}</p>}
      {list.isPending ? (
        <p role="status">Loading pictures…</p>
      ) : (
        <>
          {!list.error && !list.data?.rows.length && <p>{bin ? 'The media bin is empty.' : 'No matching pictures.'}</p>}
          <div className={styles.mediaGrid}>
            {list.data?.rows.map((pic) => (
              <article key={pic.id} className={styles.mediaTile}>
                <img src={pic.url} alt={pic.alt_text || ''} loading="lazy" />
                <strong>{pic.title || 'Picture ' + pic.id}</strong>
                <small>
                  {pic.width} × {pic.height} px
                </small>
                <div>
                  {choose && !bin && (
                    <button type="button" onClick={() => choose(pic)}>
                      Use picture
                    </button>
                  )}
                  {rights.edit && !bin && (
                    <button
                      type="button"
                      onClick={() => {
                        setActive(pic);
                        setConfirm(null);
                        setError('');
                      }}
                    >
                      Edit
                    </button>
                  )}
                  {rights.publish && (
                    <button
                      type="button"
                      onClick={() => {
                        if (bin) void save(pic, 'show');
                        else {
                          setConfirm(pic);
                          setActive(null);
                        }
                      }}
                      disabled={busy}
                    >
                      {bin ? 'Restore' : 'Delete'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {active && (
        <fieldset className={styles.mediaDetails}>
          <legend>Edit picture details</legend>
          <label>
            Title
            <input
              maxLength={150}
              value={active.title || ''}
              onChange={(e) => setActive({ ...active, title: e.target.value })}
            />
          </label>
          <label>
            Alternative text
            <textarea
              maxLength={255}
              value={active.alt_text || ''}
              onChange={(e) => setActive({ ...active, alt_text: e.target.value })}
            />
          </label>
          <div>
            <Button variant="primary" loading={busy} onClick={() => void save(active, 'edit')}>
              Save details
            </Button>{' '}
            <Button disabled={busy} onClick={() => setActive(null)}>
              Cancel
            </Button>
          </div>
        </fieldset>
      )}
      {confirm && (
        <div className={styles.mediaDetails} role="group" aria-label="Delete picture">
          <strong>Move {confirm.title || 'this picture'} to the bin?</strong>
          <p>It will leave the picker. Pages already using this picture keep their copy.</p>
          <div>
            <Button loading={busy} onClick={() => void save(confirm, 'hide')}>
              Move to bin
            </Button>{' '}
            <Button disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {(list.data?.total_pages ?? 0) > 1 && (
        <div className={styles.tools}>
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span>
            {page} / {list.data?.total_pages}
          </span>
          <Button disabled={page >= (list.data?.total_pages ?? 1)} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
