import { BuilderLoading } from './BuilderLoading';
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Upload } from 'lucide-react';
import { PER_PAGE_OPTIONS } from '@/types';
import { Button } from '@/components/ui';
import { http } from '@/lib/http';
import { PICTURE_TYPES, uploadPicture, type MediaPicture } from './pictures';
import { UploadProgress } from './UploadProgress';
import fields from './EditorFields.module.css';
import styles from './DesignTools.module.css';

export const MediaRights = createContext({ edit: false, publish: false });

interface Props {
  /** Uses one picture; the gallery is then a picker. */
  choose?: (picture: MediaPicture) => void;
  /** Uses several pictures, in the order they were picked. */
  chooseMany?: (pictures: MediaPicture[]) => void;
  /** How many pictures there is still room for when several can be picked. */
  room?: number;
}

/**
 * The media library: search and upload pictures, change their titles and descriptions, and move them to the
 * bin or back. It is also the picker for one picture, or for several at once.
 *
 * @param props - What to do with the pictures that are picked. Without it the library is only managed.
 * @returns The pictures with their buttons.
 */
export function MediaGallery({ choose, chooseMany, room = Infinity }: Props) {
  const rights = useContext(MediaRights),
    cache = useQueryClient();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [bin, setBin] = useState(false);
  const [active, setActive] = useState<MediaPicture | null>(null),
    [confirm, setConfirm] = useState<MediaPicture | null>(null);
  const [note, setNote] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<MediaPicture[]>([]);
  const [sending, setSending] = useState<{ value: number | null; place: string } | null>(null);
  const flight = useRef(false);
  const files = useRef<HTMLInputElement>(null);
  const heading = useId();
  const previousId = useRef<number | null>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const selected = active?.id ?? confirm?.id;
  useEffect(() => {
    if (selected) {
      previousId.current = selected;
      gallery.current?.querySelector<HTMLElement>('[data-picture-details]')?.focus();
    } else if (previousId.current) {
      const item = gallery.current?.querySelector<HTMLElement>('[data-picture-id="' + previousId.current + '"] button');
      (item ?? gallery.current?.querySelector('input'))?.focus();
      previousId.current = null;
    }
  }, [selected]);
  useEffect(() => {
    const term = input.trim();
    if (term === search) return;
    const timer = window.setTimeout(() => { setSearch(term); setPage(1); }, 220);
    return () => window.clearTimeout(timer);
  }, [input, search]);
  const list = useQuery({
    queryKey: ['builder-picture-library', search, page, bin, PER_PAGE_OPTIONS[0]],
    meta: { silent: true },
    queryFn: ({ signal }) =>
      http.get<{ rows: MediaPicture[]; total: number; total_pages: number }>('/builder/media', {
        params: {
          page,
          per_page: PER_PAGE_OPTIONS[0],
          type: 'picture',
          state: bin ? 'hidden' : 'active',
          ...(search ? { search } : {}),
          sort: 'uploaded_date',
          order: 'desc',
        },
        signal,
      }),
  });
  /**
   * Sends the chosen files one after another, then shows the library from its newest picture.
   *
   * @param chosen - The files, in the order the computer gives them.
   * @returns When every file has been sent or refused.
   */
  const upload = async (chosen: File[]) => {
    if (!chosen.length || flight.current) return;
    flight.current = true;
    setBusy(true);
    setError('');
    setNote('');
    const added: MediaPicture[] = [];
    const refused: string[] = [];
    for (const [at, file] of chosen.entries()) {
      const place = chosen.length > 1 ? at + 1 + ' of ' + chosen.length : '';
      setSending({ value: 0, place });
      try {
        added.push(await uploadPicture(file, (value) => setSending({ value, place })));
      } catch (problem) {
        const reason = problem instanceof Error ? problem.message : 'The picture could not be uploaded.';
        refused.push(chosen.length > 1 ? file.name + ': ' + reason : reason);
      }
    }
    setSending(null);
    flight.current = false;
    setBusy(false);
    setError(refused.join(' '));
    if (!added.length) return;
    void cache.invalidateQueries({ queryKey: ['builder-picture-library'] });
    if (choose) return choose(added[0]!);
    setPicked((now) => (chooseMany ? [...now, ...added].slice(0, room) : now));
    setInput('');
    setSearch('');
    setPage(1);
    setNote(added.length === 1 ? 'Picture uploaded.' : added.length + ' pictures uploaded.');
  };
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
    <div className={`${fields.fields} ${styles.mediaGallery}`} ref={gallery}>
      {!selected && <div className={styles.mediaSearch}>
        <label>
          <span className="visually-hidden">Search pictures</span>
          <input type="search" placeholder="Search pictures" maxLength={80} value={input}
            onChange={event => { setInput(event.target.value); setError(''); setNote(''); }} />
        </label>
        {rights.edit && !bin && <>
          <Button icon={<Upload size={16} aria-hidden="true" />} loading={sending !== null} disabled={busy} onClick={() => files.current?.click()}>Upload picture</Button>
          <input ref={files} type="file" className="visually-hidden" tabIndex={-1} aria-label="Choose a picture file" accept={PICTURE_TYPES}
            multiple={!choose} disabled={busy} onChange={event => { const chosen = [...(event.target.files ?? [])]; event.target.value = ''; void upload(chosen); }} />
        </>}
        {rights.publish && <Button variant="secondary" disabled={busy} aria-pressed={bin} onClick={() => {
          setBin(!bin);
          setPage(1);
          setError('');
          setNote('');
        }}>{bin ? 'Back to pictures' : 'Show bin'}</Button>}
      </div>}
      {sending && <UploadProgress value={sending.value} place={sending.place} />}
      {note && <p role="status">{note}</p>}
      {error && <p role="alert">{error}</p>}
      {!selected && list.error && <div role="alert" className={styles.mediaFeedback}>
        <span>{list.error.message || 'Pictures could not be loaded.'}</span>
        <Button disabled={list.isFetching} onClick={() => void list.refetch()}>Retry</Button>
      </div>}
      {!selected && (list.isPending || input.trim() !== search ? (
        <BuilderLoading label="Loading pictures…" collection />
      ) : (
        <>
          {!list.error && !list.data?.rows.length && <div className={styles.mediaFeedback}>
            <p role="status">{search ? 'No matching pictures.' : bin ? 'The media bin is empty.' : 'No pictures in the library yet.'}</p>
            {search && <Button onClick={() => setInput('')}>Clear search</Button>}
          </div>}
          <div className={styles.mediaGrid}>
            {list.data?.rows.map((pic) => {
              const isPicked = picked.some((one) => one.id === pic.id);
              return <article key={pic.id} data-picture-id={pic.id} data-picked={isPicked || undefined} aria-labelledby={heading + pic.id} className={styles.mediaTile}>
                <img src={pic.url} alt={pic.alt_text || ''} loading="lazy" />
                <strong id={heading + pic.id} title={pic.title}>{pic.title || 'Picture ' + pic.id}</strong>
                <small>
                  {pic.width} × {pic.height} px
                </small>
                <div>
                  {choose && !bin && (
                    <button type="button" className={styles.choosePicture} onClick={() => choose(pic)}>
                      Use picture
                    </button>
                  )}
                  {chooseMany && !bin && (
                    <button type="button" className={styles.choosePicture} aria-pressed={isPicked} aria-label={'Select ' + (pic.title || 'Picture ' + pic.id)}
                      disabled={!isPicked && picked.length >= room}
                      onClick={() => setPicked(isPicked ? picked.filter((one) => one.id !== pic.id) : [...picked, pic])}>
                      {isPicked && <Check size={15} aria-hidden="true" />}{isPicked ? 'Selected' : 'Select'}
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
                      data-danger={bin ? undefined : ''}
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
              </article>;
            })}
          </div>
        </>
      ))}
      {active && (
        <fieldset data-picture-details="" tabIndex={-1} className={styles.mediaDetails} disabled={busy}>
          <legend>Edit picture details</legend>
          <img src={active.url} alt={active.alt_text || ''} />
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
        <div className={styles.mediaDetails} data-picture-details="" tabIndex={-1} role="group" aria-label="Delete picture">
          <img src={confirm.url} alt={confirm.alt_text || ''} />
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
      {!selected && !list.error && input.trim() === search && (list.data?.total_pages ?? 0) > 1 && (
        <div className={styles.mediaPages}>
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span role="status">
            {page} / {list.data?.total_pages}
          </span>
          <Button disabled={page >= (list.data?.total_pages ?? 1)} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
      {chooseMany && !selected && <div className={styles.mediaPicked}>
        <span role="status">{picked.length ? picked.length + ' selected' : 'Select the pictures to add.'}{picked.length >= room && ' The gallery is full.'}</span>
        <Button variant="primary" disabled={!picked.length || busy} onClick={() => chooseMany(picked)}>
          {picked.length ? 'Add ' + picked.length + (picked.length === 1 ? ' picture' : ' pictures') : 'Add pictures'}
        </Button>
      </div>}
    </div>
  );
}
