import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, ImagePlus, Save, X } from 'lucide-react';
import { Button, Card, Field, PageHead, inputClassName, textareaClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { GiftCardDateField } from '@/modules/gift-cards/GiftCardDateField';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { webAddress } from '@/lib/webAddress';
import { mediaApi, mediaKeys } from './api';
import type { MediaForm, MediaItem } from './api';
import styles from './Media.module.css';
import spaceStyles from '../spaces/SpaceEdit.module.css';

const EMPTY: MediaForm = { name: '', publish_date: '', media_type: 'link', link: '', description: '', image_title: '', image_alt: '', enabled: true };
/* The server's own limits (media.helper.js IMAGE_MAX_BYTES / PDF_MAX_BYTES), checked here first so a
   file that would be refused is never sent. */
const IMAGE_MAX = 5 * 1024 * 1024;
const PDF_MAX = 10 * 1024 * 1024;
const IMAGE_NAME = /\.(?:jpe?g|png|webp)$/i;
const ANGLE = /[<>]/;

type Problem = keyof MediaForm | 'image' | 'pdf';
type Problems = Partial<Record<Problem, string>>;

const formOf = (item: MediaItem): MediaForm => ({
  name: item.name,
  publish_date: item.publish_date ?? '',
  media_type: item.media_type,
  link: item.link,
  description: item.description,
  image_title: item.image_title,
  image_alt: item.image_alt,
  sort_order: item.sort_order,
  enabled: item.enabled,
});

/**
 * Checks the form with the server's own rules (media.validator.js) and words, so every problem is shown
 * beside its field at once instead of one at a time after a round trip.
 *
 * @param {MediaForm} form - What is on the form.
 * @param {string | null} storedDescription - The description as stored (null for a new item): old
 *   formatted text left untouched is allowed to keep its < and >, as the server allows it.
 * @returns {Problems} Each field's problem; empty when the form can be sent.
 */
function check(form: MediaForm, storedDescription: string | null): Problems {
  const problems: Problems = {};
  const name = form.name.trim();
  if (!name) problems.name = 'Please enter a title.';
  else if (ANGLE.test(name)) problems.name = 'A title can’t contain < or >.';
  if (!form.publish_date) problems.publish_date = 'Please choose a publish date.';
  const link = form.link.trim();
  if (form.media_type === 'link' && link && !/^https?:\/\/\S+$/i.test(link)) problems.link = 'The article link must start with http:// or https://.';
  if ((storedDescription === null || form.description !== storedDescription) && ANGLE.test(form.description)) problems.description = 'The description can’t contain < or >.';
  if (ANGLE.test(form.image_title)) problems.image_title = 'The picture title can’t contain < or >.';
  if (ANGLE.test(form.image_alt)) problems.image_alt = 'The picture description can’t contain < or >.';
  if (form.sort_order !== undefined) {
    if (!Number.isInteger(form.sort_order)) problems.sort_order = 'Sort order must be a whole number.';
    else if (form.sort_order < 0) problems.sort_order = 'Sort order cannot be below 0.';
    else if (form.sort_order > 1000000) problems.sort_order = 'Sort order is too large.';
  }
  return problems;
}

/**
 * Add or edit a media item, laid out like every other edit page: the details, what "Read" opens, the
 * picture and whether the app shows it. A chosen picture or PDF is uploaded when the item is saved, so a
 * new item is complete in one step. Saving opens the item's page.
 */
export default function MediaFormPage() {
  const params = useParams();
  const id = Number(params.id);
  const edit = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const switchLabel = useId();
  const [form, setForm] = useState<MediaForm>(EMPTY);
  const [baseline, setBaseline] = useState<MediaForm>(EMPTY);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [picture, setPicture] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const flight = useRef(false);
  const leaving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const record = useQuery({ queryKey: mediaKeys.one(id), queryFn: ({ signal }) => mediaApi.one(id, signal), enabled: edit });

  useEffect(() => {
    document.title = `${edit ? 'Edit media item' : 'Add media item'} · SniffSpace Admin`;
  }, [edit]);
  useEffect(() => {
    if (edit && record.data && loadedId !== id) {
      setForm(formOf(record.data));
      setBaseline(formOf(record.data));
      setLoadedId(id);
    }
  }, [edit, record.data, loadedId, id]);
  /* The chosen picture is shown before it is uploaded; its temporary address is released when it changes. */
  useEffect(() => {
    if (!picture || typeof URL.createObjectURL !== 'function') {
      setPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(picture);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline) || picture !== null || pdf !== null;
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  const set = <K extends keyof MediaForm>(key: K, value: MediaForm[K]) => {
    setForm((old) => ({ ...old, [key]: value }));
    setProblems((old) => (old[key] ? { ...old, [key]: undefined } : old));
    setFormError('');
  };

  const choose = (kind: 'image' | 'pdf', file: File | undefined) => {
    if (!file) return;
    const problem =
      kind === 'image'
        ? !IMAGE_NAME.test(file.name)
          ? 'Only JPG, PNG or WEBP pictures are allowed.'
          : file.size > IMAGE_MAX
            ? 'The picture is too large. The limit is 5 MB.'
            : ''
        : !/\.pdf$/i.test(file.name)
          ? 'Only a PDF file can be uploaded here.'
          : file.size > PDF_MAX
            ? 'The PDF is too large. The limit is 10 MB.'
            : '';
    setProblems((old) => ({ ...old, [kind]: problem || undefined }));
    if (problem) return;
    if (kind === 'image') setPicture(file);
    else setPdf(file);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (flight.current) return;
    const found = check(form, edit ? (record.data?.description ?? '') : null);
    if (Object.values(found).some(Boolean)) {
      setProblems(found);
      /* The first field to fix gets the focus, so a long form never hides its own problem. */
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    flight.current = true;
    setBusy(true);
    setFormError('');
    const body: MediaForm = { ...form, name: form.name.trim(), link: form.media_type === 'link' ? form.link.trim() : '' };
    try {
      let savedId = id;
      try {
        if (edit) await mediaApi.edit(id, body);
        else savedId = (await mediaApi.create(body)).id;
      } catch (failure) {
        setFormError(messageOf(failure));
        return;
      }
      /* The details are saved; the files follow, one at a time, each saying for itself whether it made it. */
      const failed: Problems = {};
      if (picture) {
        try {
          await mediaApi.uploadImage(savedId, picture);
          setPicture(null);
        } catch (failure) {
          failed.image = `The picture was not uploaded: ${messageOf(failure)}`;
        }
      }
      if (pdf && form.media_type === 'pdf') {
        try {
          await mediaApi.uploadPdf(savedId, pdf);
          setPdf(null);
        } catch (failure) {
          failed.pdf = `The PDF was not uploaded: ${messageOf(failure)}`;
        }
      }
      await cache.invalidateQueries({ queryKey: mediaKeys.all });
      const fileProblems = Object.values(failed).filter(Boolean).join(' ');
      if (fileProblems && edit) {
        /* Stay on the form: the details are saved, the file is still chosen, so Save tries it again. */
        setBaseline(body);
        setForm(body);
        setProblems(failed);
        toast.error('The details were saved, but a file was not', fileProblems);
        return;
      }
      if (fileProblems) toast.error('Media item added without its file', `${fileProblems} Add it from Edit.`);
      else toast.success(edit ? 'Media item saved' : 'Media item added');
      leaving.current = true;
      void navigate(`/marketing/media/${savedId}`, { replace: true });
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  const crumbs = [{ label: 'Marketing' }, { label: 'Media', to: '/marketing/media' }, ...(edit ? [{ label: `#${id}`, to: `/marketing/media/${id}` }, { label: 'Edit' }] : [{ label: 'Add' }])];
  if (edit && record.error) return (<><PageHead title="Edit media item" crumbs={crumbs} /><ErrorState error={record.error} onRetry={() => void record.refetch()} /></>);
  if (edit && (!record.data || loadedId !== id)) return (<><PageHead title="Edit media item" crumbs={crumbs} /><PawLoader layout="page" label="Opening the media item…" /></>);

  const item = edit ? record.data : undefined;
  const uploadsReady = item?.uploads_ready !== false;
  const storedPdf = item?.media_type === 'pdf' && item.pdf_name ? item : null;
  const shownPicture = preview || item?.image_url || null;
  const leave = () => void navigate(edit ? `/marketing/media/${id}` : '/marketing/media');

  return (
    <>
      <PageHead title={edit ? 'Edit media item' : 'Add media item'} subtitle={edit ? `Media item #${id} · shown on the app’s News room page.` : 'A press item for the app’s News room page.'} crumbs={crumbs} />
      {item?.description_has_markup ? <p className={styles.notice} role="status">The old admin stored formatting in this description. Leave it untouched to keep it as it is; if you change it, type plain text (no &lt; or &gt;).</p> : null}
      {!uploadsReady ? <p className={styles.notice} role="status">File uploads are not set up on this server yet, so the picture and PDF cannot be changed here. The other details can still be saved.</p> : null}
      <form ref={formRef} onSubmit={(event) => void save(event)} noValidate className={styles.formLayout}>
        <div className={styles.columns}>
          <div className={styles.stack}>
            <Card title="Item details" description="The title and the publish date appear on the app’s News room card.">
              <div className={styles.grid}>
                <div className={styles.wide}>
                  <Field label="Title" required error={problems.name} hint={`${form.name.length} of 500 characters`}>
                    {({ id: fieldId, describedBy, invalid }) => <input id={fieldId} className={inputClassName} value={form.name} maxLength={500} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('name', e.target.value)} />}
                  </Field>
                </div>
                <GiftCardDateField label="Publish date" value={form.publish_date} onChange={(value) => set('publish_date', value)} error={problems.publish_date} required />
                <Field label="Sort order" error={problems.sort_order} hint={edit ? 'A higher number is shown first.' : 'A higher number is shown first. Empty puts it next in line.'}>
                  {({ id: fieldId, describedBy, invalid }) => (
                    <input id={fieldId} className={inputClassName} type="number" inputMode="numeric" min={0} max={1000000} step={1} value={form.sort_order ?? ''} placeholder="Next in line" aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('sort_order', e.target.value === '' ? undefined : Number(e.target.value))} />
                  )}
                </Field>
                <div className={styles.wide}>
                  <Field label="Description" error={problems.description} hint={`${form.description.length} of 20,000 characters. Kept with the item; the News room card does not show it.`}>
                    {({ id: fieldId, describedBy, invalid }) => <textarea id={fieldId} className={textareaClassName} rows={6} maxLength={20000} value={form.description} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('description', e.target.value)} />}
                  </Field>
                </div>
              </div>
            </Card>
            <Card title="Visibility" description="A hidden item stays here and can be shown again at any time.">
              <div className={styles.switchRow}>
                <span id={switchLabel} className={styles.switchLabel}>
                  <strong>Show on the app’s News room page</strong>
                  <small>{form.enabled ? 'Shown: guests see this item.' : 'Hidden: guests do not see this item.'}</small>
                </span>
                <button type="button" role="switch" aria-checked={form.enabled} aria-labelledby={switchLabel} className={styles.toggle} disabled={busy} onClick={() => set('enabled', !form.enabled)} />
              </div>
            </Card>
          </div>

          <div className={styles.stack}>
            <Card title="What “Read” opens" description="Where the app’s Read button takes a reader.">
              <div role="radiogroup" aria-label="What Read opens" className={styles.kinds}>
                <button type="button" role="radio" aria-checked={form.media_type === 'link'} disabled={busy} onClick={() => set('media_type', 'link')}>
                  <ExternalLink size={16} aria-hidden="true" />
                  Article link
                </button>
                <button type="button" role="radio" aria-checked={form.media_type === 'pdf'} disabled={busy} onClick={() => set('media_type', 'pdf')}>
                  <FileText size={16} aria-hidden="true" />
                  PDF file
                </button>
              </div>
              {form.media_type === 'link' ? (
                <Field label="Article link" error={problems.link} hint="Starts with http:// or https://. Leave empty for no Read button.">
                  {({ id: fieldId, describedBy, invalid }) => <input id={fieldId} className={inputClassName} type="url" inputMode="url" autoComplete="off" maxLength={500} value={form.link} placeholder="https://" aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('link', e.target.value)} />}
                </Field>
              ) : (
                <>
                  <div className={styles.fileTile}>
                    <span className={styles.fileIcon}>
                      <FileText size={22} aria-hidden="true" />
                    </span>
                    <span className={styles.fileInfo}>
                      <strong>{pdf ? pdf.name : storedPdf ? storedPdf.pdf_name : 'No PDF yet'}</strong>
                      {pdf ? (
                        <small>Uploaded when you save.</small>
                      ) : webAddress(storedPdf?.url) ? (
                        <a href={webAddress(storedPdf?.url)!} target="_blank" rel="noopener noreferrer">
                          Open the current PDF
                        </a>
                      ) : (
                        <small>The app shows no Read button until a PDF is uploaded. PDF, up to 10 MB.</small>
                      )}
                    </span>
                    {pdf ? (
                      <Button size="sm" variant="ghost" icon={<X size={16} aria-hidden="true" />} disabled={busy} onClick={() => setPdf(null)}>
                        Discard
                      </Button>
                    ) : null}
                    <label className={styles.fileChoose}>
                      <span>{pdf || storedPdf ? 'Replace PDF' : 'Choose PDF'}</span>
                      <input type="file" accept="application/pdf,.pdf" className="visually-hidden" disabled={busy || !uploadsReady} onChange={(e) => { choose('pdf', e.target.files?.[0]); e.target.value = ''; }} />
                    </label>
                  </div>
                  {problems.pdf ? <p className={styles.error} role="alert">{problems.pdf}</p> : null}
                </>
              )}
            </Card>

            <Card title="Picture" description="JPG, PNG or WEBP, up to 5 MB. Shown on the News room card.">
              <ul className={spaceStyles.photos}>
                {shownPicture ? (
                  <li className={spaceStyles.photo}>
                    <img src={shownPicture} alt={form.image_alt || form.name} />
                    <span className={spaceStyles.cover}>{picture ? 'New picture' : 'Current picture'}</span>
                    {picture ? (
                      <div className={spaceStyles.photoActions}>
                        <Button size="sm" variant="ghost" icon={<X size={16} aria-hidden="true" />} disabled={busy} onClick={() => setPicture(null)}>
                          Discard
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ) : null}
                <li className={`${spaceStyles.photo} ${spaceStyles.addPhoto}`}>
                  <label>
                    <ImagePlus size={22} aria-hidden="true" />
                    <span>{shownPicture ? 'Replace picture' : 'Add picture'}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="visually-hidden" disabled={busy || !uploadsReady} onChange={(e) => { choose('image', e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                </li>
              </ul>
              {picture ? <p className={spaceStyles.note}>{picture.name} · Uploaded when you save.</p> : item?.image_name ? <p className={spaceStyles.note}>Current file: {item.image_name}</p> : null}
              {problems.image ? <p className={styles.error} role="alert">{problems.image}</p> : null}
              <div className={`${styles.grid} ${styles.pictureFields}`}>
                <Field label="Picture title" error={problems.image_title} hint={`${form.image_title.length} of 100 characters. Empty uses the item’s title.`}>
                  {({ id: fieldId, describedBy, invalid }) => <input id={fieldId} className={inputClassName} maxLength={100} value={form.image_title} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('image_title', e.target.value)} />}
                </Field>
                <Field label="Picture description" error={problems.image_alt} hint="Read aloud by screen readers. Up to 100 characters; empty uses the title.">
                  {({ id: fieldId, describedBy, invalid }) => <input id={fieldId} className={inputClassName} maxLength={100} value={form.image_alt} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('image_alt', e.target.value)} />}
                </Field>
              </div>
            </Card>
          </div>
        </div>

        <div className={styles.actions}>
          <span>{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
          {formError ? <p className={styles.error} role="alert">{formError}</p> : null}
          <Button type="button" variant="secondary" disabled={busy} onClick={leave}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={busy}>
            {edit ? 'Save item' : 'Add item'}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this media item will be lost. A chosen picture or PDF has not been uploaded."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
