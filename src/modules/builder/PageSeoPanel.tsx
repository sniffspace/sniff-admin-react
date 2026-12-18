import { BuilderLoading } from './BuilderLoading';
import { useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EditorPopover as Modal } from './EditorPopover';
import { Button, inputClassName } from '@/components/ui';
import { http } from '@/lib/http';
import fields from './EditorFields.module.css';
import styles from './PageSeoPanel.module.css';

const groups = [
  [
    'Search results',
    [
      ['title', 'Page title', 255],
      ['description', 'Search description', 500],
      ['canonical', 'Canonical address', 255],
    ],
  ],
  [
    'Social sharing',
    [
      ['og_title', 'Sharing title', 255],
      ['og_description', 'Sharing description', 500],
      ['og_image', 'Sharing picture URL', 500],
      ['twitter_title', 'X card title', 255],
      ['twitter_description', 'X card description', 500],
    ],
  ],
] as const;
type Key = (typeof groups)[number][1][number][0];
type Fields = Record<Key, string>;
type SeoRecord = { fields: Fields; token: string };

interface Props {
  open: boolean;
  close: () => void;
  pageKey: string;
  builder?: boolean;
  canSave: boolean;
  structuredData?: ReactNode;
}

/** Edits the metadata actually used for the page address without leaving the canvas. */
export function PageSeoPanel({ open, close, pageKey, builder = false, canSave, structuredData }: Props) {
  const id = useId();
  const endpoint = (builder ? '/builder/page/' : '/pages/') + encodeURIComponent(pageKey) + '/seo';
  const cache = useQueryClient();
  const queryKey = ['page-seo', endpoint];
  const record = useQuery({
    queryKey,
    queryFn: ({ signal }) => http.get<SeoRecord>(endpoint, { signal }),
    enabled: open,
    refetchOnWindowFocus: false,
  });
  const [draft, setDraft] = useState<SeoRecord>();
  const [message, setMessage] = useState('');
  const current = draft ?? record.data;
  const save = useMutation({
    mutationFn: (data: SeoRecord) => http.put<SeoRecord>(endpoint, data, { quiet: true }),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      setDraft(undefined);
      setMessage('SEO settings saved.');
    },
  });
  if (!open) return null;
  const update = (key: Key, value: string) => {
    if (!current) return;
    setDraft({ ...current, fields: { ...current.fields, [key]: value } });
    setMessage('');
  };
  return (
    <Modal open title="Page SEO" onClose={close}>
      <div className={`${styles.panel} ${fields.fields}`}>
        {record.isLoading && <BuilderLoading label="Loading SEO settings…" />}
        {record.isError && (
          <p role="alert">
            SEO settings could not be loaded. <Button onClick={() => void record.refetch()}>Try again</Button>
          </p>
        )}
        {current && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave && !save.isPending) save.mutate(current);
            }}
          >
            {groups.map(([group, fields]) => (
              <fieldset key={group} disabled={!canSave || save.isPending}>
                <legend>{group}</legend>
                {fields.map(([key, label, max]) => (
                  <div className={styles.field} key={key}>
                    <label htmlFor={id + key}>{label}</label>
                    {key.endsWith('description') ? (
                      <textarea
                        className={inputClassName}
                        id={id + key}
                        rows={2}
                        maxLength={max}
                        value={current.fields[key] ?? ''}
                        onChange={(e) => update(key, e.target.value)}
                      />
                    ) : (
                      <input
                        className={inputClassName}
                        id={id + key}
                        type="text"
                        inputMode={key === 'og_image' || key === 'canonical' ? 'url' : 'text'}
                        maxLength={max}
                        value={current.fields[key] ?? ''}
                        onChange={(e) => update(key, e.target.value)}
                      />
                    )}
                  </div>
                ))}
              </fieldset>
            ))}
            {save.isError && (
              <p role="alert">
                {save.error.message}{' '}
                <Button
                  type="button"
                  onClick={() => {
                    setDraft(undefined);
                    save.reset();
                    void record.refetch();
                  }}
                >
                  Reload saved SEO
                </Button>
              </p>
            )}
            {message && <p role="status">{message}</p>}
            {canSave && (
              <div className={styles.footer}>
                <small>Saving updates this page’s search and sharing metadata immediately.</small>
                <Button type="submit" variant="primary" loading={save.isPending}>
                  Save SEO settings
                </Button>
              </div>
            )}
          </form>
        )}
        {structuredData}
      </div>
    </Modal>
  );
}
