import { BuilderLoading } from '../builder/BuilderLoading';
import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, FileText, Pencil, Upload } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button, Field, inputClassName } from '@/components/ui';
import { ApiError, messageOf } from '@/lib/http';
import { toast } from '@/hooks/useToast';
import {
  brochureAddress, brochureFileProblem, brochureKey, brochureProblems, changeVisibility, publishBrochure,
  type Brochure, type BrochureFields, type BrochureProblems, type useBrochures,
} from './brochures';
import styles from './BrochureEditor.module.css';

type Catalogue = ReturnType<typeof useBrochures>;
type EditorProps = { id: number; list: Catalogue; close: () => void; refresh: () => void };
const controls = [
  ['title', 'Brochure title', 255],
  ['download_url', 'PDF address', 255],
  ['image', 'Cover picture address', 100],
  ['file_size', 'File size (MB)', 6],
] as const;

/**
 * Shows the published records separately from the page's editable form labels.
 * @param props - Current brochure list, busy state and selection action.
 * @returns Accessible layer controls, including loading, empty and retry states.
 */
export function BrochureList({ list, open, disabled }: { list: Catalogue; open: (id: number) => void; disabled: boolean }) {
  return <section className={styles.list} aria-label="Published brochures">
    <strong>Published brochures</strong>
    {list.isPending && <BuilderLoading label="Loading brochures…" collection />}
    {list.isError && <div role="alert">Could not refresh brochures. <Button size="sm" disabled={list.isFetching} onClick={() => void list.refetch()}>Try again</Button></div>}
    {list.data?.rows.length === 0 && <p>No brochures published. Select Add brochure to get started.</p>}
    {list.data?.rows.map(row => <button type="button" key={row.id} aria-haspopup="dialog"
      disabled={disabled} onClick={() => open(row.id)}>
      <FileText size={18} aria-hidden="true" />
      <span><span className="visually-hidden">Edit brochure: </span>{row.title} <small>PDF{Number(row.file_size) > 0 ? ' · ' + row.file_size + ' MB' : ''}</small></span>
      <Pencil size={15} aria-hidden="true" />
    </button>)}
    {Boolean(list.data?.archived?.length) && <>
      <strong>Archived brochures</strong>
      {list.data?.archived?.map(row => <button type="button" key={row.id} disabled={disabled} aria-haspopup="dialog" onClick={() => open(row.id)}>
        <Archive size={18} aria-hidden="true" />
        <span><span className="visually-hidden">Restore brochure </span>{row.title} <small>Archived</small></span>
        <ArchiveRestore size={16} aria-hidden="true" />
      </button>)}
    </>}
  </section>;
}

/**
 * Resolves the requested record by ID before showing any editable fields.
 * @param props - A brochure ID, or zero to create, and catalogue actions.
 * @returns A form or an explicit recovery state if the preview is out of date.
 */
export function BrochureEditor(props: EditorProps) {
  const { id, list, close } = props;
  const archived = list.data?.archived?.find(row => row.id === id);
  const item = archived ?? list.data?.rows.find(row => row.id === id);
  if (id && !item) return <Modal open title="Edit brochure" onClose={close}>
    {list.isFetching ? <BuilderLoading label="Loading brochure…" /> : <>
      <p role="alert">This brochure could not be found. Refresh the list and try again.</p>
      <Button onClick={() => void list.refetch()}>Refresh brochures</Button>
    </>}
  </Modal>;
  return <BrochureForm key={id} {...props} item={item} archived={Boolean(archived)} />;
}

/**
 * Keeps the reviewed brochure revision independent of unsaved page changes.
 * @param props - The selected item and the editor's close and refresh actions.
 * @returns A details form with an explicit publication review.
 */
function BrochureForm({ item, close, refresh, list, archived }: EditorProps & { item?: Brochure; archived: boolean }) {
  const cache = useQueryClient();
  const [original, setOriginal] = useState(item);
  const [fields, setFields] = useState<BrochureFields>(() => ({
    title: item?.title ?? '', download_url: item?.download_url ?? '', image: item?.image ?? '', file_size: item?.file_size ?? '',
  }));
  const [errors, setErrors] = useState<BrochureProblems>({});
  const [failure, setFailure] = useState('');
  const [conflict, setConflict] = useState(false);
  const [review, setReview] = useState(false);
  const [restore, setRestore] = useState(archived);
  const [visibility, setVisibility] = useState(archived);
  const [file, setFile] = useState<File>();
  const [fileIssue, setFileIssue] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = body.current?.querySelector<HTMLElement>(review || visibility ? 'h3' : 'input[aria-invalid="true"]');
    (target ?? body.current?.querySelector('input'))?.focus();
  }, [review, visibility]);

  /**
   * Sends exactly one reviewed change and refreshes the catalogue without resaving the page.
   * @returns A promise settling once the result is reflected in the editor.
   */
  async function publish() {
    if ((!review && !visibility) || flight.current) return;
    flight.current = true;
    setBusy(true);
    setProgress(null);
    setFailure('');
    let result;
    try {
      await cache.cancelQueries({ queryKey: brochureKey, exact: true });
      result = visibility && original
        ? await changeVisibility(original, !restore)
        : await publishBrochure(fields, original, file, setProgress);
    } catch (error) {
      const field = error instanceof ApiError ? (error.body as { data?: { field?: string } })?.data?.field : undefined;
      const problem = messageOf(error);
      if (field === 'file') setFileIssue(problem);
      else if (field && controls.some(([key]) => key === field)) setErrors({ [field]: problem });
      else setFailure(problem);
      setConflict(Boolean(!field && original && error instanceof ApiError && error.status === 409));
      setReview(false);
      flight.current = false;
      setBusy(false);
      return;
    }
    // A failed refresh after a confirmed publication must never invite a second write.
    if ('rows' in result) cache.setQueryData(brochureKey, { rows: result.rows, archived: result.archived });
    else void cache.invalidateQueries({ queryKey: brochureKey, exact: true });
    toast.success(visibility ? (restore ? 'Brochure restored' : 'Brochure archived') : 'Brochure published',
      'rows' in result ? (visibility ? original?.title : fields.title) : 'Reload to see the latest list.');
    close();
    refresh();
  }

  /**
   * Discards the local brochure form only when the editor chooses to reload after a conflict.
   * @returns A promise settling once the current revision is available.
   */
  async function reload() {
    const response = await list.refetch();
    const hidden = response.data?.archived?.find(row => row.id === original?.id);
    const latest = hidden ?? response.data?.rows.find(row => row.id === original?.id);
    if (!latest || response.isError) return setFailure('Could not reload this brochure. Your changes are still here.');
    setOriginal(latest);
    setFile(undefined);
    setFileIssue('');
    setRestore(Boolean(hidden));
    setVisibility(Boolean(hidden));
    setFields({ title: latest.title, download_url: latest.download_url, image: latest.image, file_size: latest.file_size });
    setErrors({});
    setConflict(false);
    setFailure('');
  }

  const title = visibility ? (restore ? 'Restore brochure' : 'Archive brochure') : review ? 'Review brochure' : original ? 'Edit brochure' : 'Add brochure';
  const fileSize = file && (file.size < 10486 ? Math.max(1, Math.ceil(file.size / 1024)) + ' KB' : Number((file.size / 1048576).toFixed(2)) + ' MB');
  const retry = <>
    {failure && <p role="alert">{failure}</p>}
    {conflict && <Button disabled={list.isFetching || busy} onClick={() => void reload()}>Discard edits and reload brochure</Button>}
  </>;
  return <Modal open title={title} onClose={close} busy={busy}
    description="Brochures are published separately from your page draft.">
    <div className={styles.form} ref={body}>
      {visibility && original ? <>
        <h3 tabIndex={-1}>{original.title}</h3>
        <p>{restore ? 'This document will appear in the website and app catalogue again.'
          : 'This removes the brochure from the website and app catalogue. Existing PDF links still work. The download count and original file are kept.'}</p>
        {!restore && <p>Any unsaved edits to this brochure will be discarded.</p>}
        {retry}
        <div className={styles.actions}>
          <Button disabled={busy} onClick={restore ? close : () => setVisibility(false)}>Cancel</Button>
          <Button variant={restore ? 'primary' : 'danger'} loading={busy} onClick={() => void publish()}>
            {restore ? 'Confirm restore' : 'Confirm archive'}
          </Button>
        </div>
      </> : review ? <>
        <h3 tabIndex={-1}>{fields.title}</h3>
        <dl className={styles.summary}>
          <dt>PDF</dt><dd>{file ? file.name : brochureAddress(fields.download_url)
            ? <a href={fields.download_url} target="_blank" rel="noopener noreferrer">{fields.download_url}</a> : fields.download_url}</dd>
          <dt>File size</dt><dd>{fileSize ?? (Number(fields.file_size) ? fields.file_size + ' MB' : 'Unknown')}</dd>
          <dt>Cover picture</dt><dd>{brochureAddress(fields.image, true)
            ? <a href={fields.image} target="_blank" rel="noopener noreferrer">{fields.image}</a> : fields.image || 'No cover picture'}</dd>
        </dl>
        <p>Publishing changes the website and app immediately. Your page draft will stay as it is.</p>
        {file && busy && <div className={styles.transfer} role="status">
          <span>{progress === 100 ? 'Storing PDF and publishing…' : progress === null ? 'Uploading PDF…' : 'Uploading PDF · ' + progress + '%'}</span>
          <progress aria-label="PDF upload" max={100} value={progress ?? undefined} />
        </div>}
        <div className={styles.actions}>
          <Button disabled={busy} onClick={() => setReview(false)}>Back to details</Button>
          <Button loading={busy} variant="primary" onClick={() => void publish()}>Publish brochure</Button>
        </div>
      </> : <form className={styles.form} noValidate onSubmit={event => {
        event.preventDefault();
        const next = { title: fields.title.trim(), image: fields.image.trim(), download_url: fields.download_url.trim(), file_size: fields.file_size.trim() };
        const problems = brochureProblems(next, original, Boolean(file));
        setErrors(problems);
        setFailure('');
        const invalid = Object.keys(problems)[0];
        if (invalid) event.currentTarget.querySelector<HTMLInputElement>('input[name="' + invalid + '"]')?.focus();
        else if (fileIssue) event.currentTarget.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
        else { setFields(next); setReview(true); }
      }}>
        {controls.map(([key, label, max]) => <div key={key} className={styles.control} hidden={Boolean(file && key === 'file_size')}>
          {key === 'download_url' && <div className={styles.upload}>
            <div className={styles.actions}>
              <label className={styles.pick}>
                <Upload size={16} aria-hidden="true" />{file ? 'Replace PDF' : 'Upload PDF'}
                <input type="file" accept="application/pdf,.pdf" aria-label={file ? 'Replace PDF' : 'Upload PDF'} disabled={busy}
                  aria-invalid={Boolean(fileIssue)} aria-describedby="brochure-file-hint" onChange={event => {
                    const next = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (!next) return;
                    const problem = brochureFileProblem(next);
                    setFile(problem ? undefined : next);
                    setFileIssue(problem);
                    setErrors({ ...errors, download_url: undefined, file_size: undefined });
                    setFailure('');
                  }} />
              </label>
              {(file || fileIssue) && <Button size="sm" disabled={busy} onClick={() => { setFile(undefined); setFileIssue(''); }}>
                {file ? 'Remove selected PDF' : 'Use a link'}
              </Button>}
            </div>
            <p id="brochure-file-hint" role="status">{file ? file.name + ' · ' + fileSize + '. Upload starts when you publish.' : 'Choose a PDF up to 10 MB or enter a link below.'}</p>
            {fileIssue && <p className={styles.error} role="alert">{fileIssue}</p>}
          </div>}
          {!(file && (key === 'download_url' || key === 'file_size')) && <Field label={label} fullWidth required={key !== 'image'} error={errors[key]}
          hint={key === 'download_url' ? 'Use a direct HTTPS link to a PDF without a query string or fragment.'
            : key === 'image' ? 'Optional. Use a direct HTTPS link to a JPG, PNG, WebP or AVIF picture.'
            : key === 'file_size' ? 'Use up to two decimal places.' : undefined}>
          {({ id, describedBy, invalid }) => <input id={id} name={key} className={inputClassName} maxLength={max} value={fields[key]}
            aria-invalid={invalid} aria-describedby={describedBy} required={key !== 'image'} disabled={busy}
            inputMode={key === 'file_size' ? 'decimal' : key === 'title' ? 'text' : 'url'}
            onChange={event => {
              setFields({ ...fields, [key]: event.target.value });
              if (key === 'download_url') setFileIssue('');
              setErrors({ ...errors, [key]: undefined });
              setFailure('');
            }} />}
        </Field>}</div>)}
        {retry}
        <div className={styles.actions}>
          {original && <Button variant="dangerQuiet" icon={<Archive size={16} aria-hidden="true" />} disabled={busy}
            onClick={() => { setFailure(''); setVisibility(true); }}>Archive brochure</Button>}
          <Button onClick={close}>Cancel</Button>
          <Button type="submit" disabled={busy || (list.isFetching && conflict)} variant="primary">Review brochure</Button>
        </div>
      </form>}
    </div>
  </Modal>;
}
