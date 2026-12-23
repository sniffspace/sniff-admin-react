import { BuilderLoading } from './BuilderLoading';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EditorPopover as Modal } from './EditorPopover';
import { Button, inputClassName } from '@/components/ui';
import { toast } from '@/hooks/useToast';
import { ApiError, http } from '@/lib/http';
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
const KEYS: readonly Key[] = groups.flatMap(([, list]) => list.map(([key]) => key));

/**
 * Reads which field a refused save is about.
 *
 * @param failure - The failed request.
 * @returns The key of the field the server named, or nothing when the refusal is about the whole form.
 */
function refusedField(failure: unknown): Key | undefined {
  if (!(failure instanceof ApiError) || failure.status !== 400) return undefined;
  const named = (failure.body as { data?: { field?: string } | null } | undefined)?.data?.field?.replace(/^fields\./, '');
  return KEYS.find(key => key === named);
}

/**
 * Tells a save stopped by somebody else's newer version from every other failure.
 *
 * @param failure - The failed request, if any.
 * @returns True when the saved settings changed since this form was opened.
 */
const changedElsewhere = (failure: unknown) => failure instanceof ApiError && failure.status === 409;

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
  // The one field the server refused, with its reason: it is shown under that field.
  const [problem, setProblem] = useState<{ key: Key; message: string }>();
  const current = draft ?? record.data;
  const save = useMutation({
    mutationFn: (data: SeoRecord) => http.put<SeoRecord>(endpoint, data, { quiet: true }),
    onSuccess: (data) => {
      cache.setQueryData(queryKey, data);
      setDraft(undefined);
      setProblem(undefined);
      toast.success('SEO settings saved');
    },
    onError: (failure) => {
      const key = refusedField(failure);
      if (key) setProblem({ key, message: failure.message });
      // A newer saved version stays in the panel, beside the button that reads it again.
      else if (!changedElsewhere(failure)) toast.error('SEO settings not saved', failure.message);
    },
  });
  const saving = save.isPending;
  const refused = problem?.key;
  useEffect(() => {
    // The fields are switched off while a save runs, so the refused one takes the keyboard once they are back.
    if (!saving && refused) document.getElementById(id + refused)?.focus();
  }, [id, saving, refused]);
  if (!open) return null;
  const update = (key: Key, value: string) => {
    if (!current) return;
    setDraft({ ...current, fields: { ...current.fields, [key]: value } });
    if (problem?.key === key) setProblem(undefined);
  };
  /**
   * Ties a field to its reason, so a screen reader says the reason with the field.
   *
   * @param key - The field's key.
   * @returns The attributes for the field's own control.
   */
  const marks = (key: Key) => (problem?.key === key ? { 'aria-invalid': true, 'aria-describedby': id + key + '-problem' } : {});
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
            noValidate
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
                        {...marks(key)}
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
                        {...marks(key)}
                      />
                    )}
                    {problem?.key === key && (
                      <p id={id + key + '-problem'} role="alert" className={styles.problem}>
                        {problem.message}
                      </p>
                    )}
                  </div>
                ))}
              </fieldset>
            ))}
            {changedElsewhere(save.error) && (
              <p role="alert" className={styles.problem}>
                {save.error?.message}{' '}
                <Button
                  type="button"
                  onClick={() => {
                    setDraft(undefined);
                    setProblem(undefined);
                    save.reset();
                    void record.refetch();
                  }}
                >
                  Reload saved SEO
                </Button>
              </p>
            )}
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
