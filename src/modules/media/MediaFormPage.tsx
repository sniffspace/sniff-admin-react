import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, ImagePlus } from 'lucide-react';
import { Button, Card, Field, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { GiftCardDateField } from '@/modules/gift-cards/GiftCardDateField';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { mediaApi, mediaKeys } from './api';
import type { MediaForm, MediaItem } from './api';
import styles from './Media.module.css';

const EMPTY: MediaForm = { name: '', publish_date: '', media_type: 'link', link: '', description: '', image_title: '', image_alt: '', enabled: true };
const IMAGE_MAX = 5 * 1024 * 1024;
const PDF_MAX = 10 * 1024 * 1024;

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
 * Add or edit a media item. The words are saved first; the picture and the PDF are files and are
 * uploaded to an item that already exists, so a new item is saved and then opened for its files.
 */
export default function MediaFormPage() {
  const params = useParams();
  const id = Number(params.id);
  const edit = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [form, setForm] = useState<MediaForm>(EMPTY);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<'image' | 'pdf' | null>(null);
  const flight = useRef(false);
  const record = useQuery({ queryKey: mediaKeys.one(id), queryFn: ({ signal }) => mediaApi.one(id, signal), enabled: edit });

  useEffect(() => {
    document.title = `${edit ? 'Edit media item' : 'Add media item'} · SniffSpace Admin`;
  }, [edit]);
  useEffect(() => {
    if (edit && record.data && loadedId !== id) {
      setForm(formOf(record.data));
      setLoadedId(id);
    }
  }, [edit, record.data, loadedId, id]);

  const set = <K extends keyof MediaForm>(key: K, value: MediaForm[K]) => {
    setForm((old) => ({ ...old, [key]: value }));
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (flight.current) return;
    if (!form.name.trim()) return setError('Please enter a title.');
    if (!form.publish_date) return setError('Please choose a publish date.');
    if (form.media_type === 'link' && form.link.trim() && !/^https?:\/\//i.test(form.link.trim())) return setError('The article link must start with http:// or https://.');
    flight.current = true;
    setBusy(true);
    try {
      const body: MediaForm = { ...form, name: form.name.trim(), link: form.media_type === 'link' ? form.link.trim() : '' };
      if (edit) {
        await mediaApi.edit(id, body);
        await cache.invalidateQueries({ queryKey: mediaKeys.all });
        toast.success('Media item saved');
        void navigate('/marketing/media');
      } else {
        const created = await mediaApi.create(body);
        await cache.invalidateQueries({ queryKey: mediaKeys.all });
        toast.success('Media item added', 'Now add its picture.');
        void navigate(`/marketing/media/${created.id}/edit`);
      }
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      flight.current = false;
      setBusy(false);
    }
  };

  const upload = async (kind: 'image' | 'pdf', file: File | undefined) => {
    if (!file || uploading) return;
    if (file.size > (kind === 'image' ? IMAGE_MAX : PDF_MAX)) {
      toast.error('That file is too large', kind === 'image' ? 'A picture can be up to 5 MB.' : 'A PDF can be up to 10 MB.');
      return;
    }
    setUploading(kind);
    try {
      if (kind === 'image') await mediaApi.uploadImage(id, file);
      else await mediaApi.uploadPdf(id, file);
      await cache.invalidateQueries({ queryKey: mediaKeys.all });
      toast.success(kind === 'image' ? 'Picture uploaded' : 'PDF uploaded');
    } catch (failure) {
      toast.error(kind === 'image' ? 'The picture was not uploaded' : 'The PDF was not uploaded', messageOf(failure));
    } finally {
      setUploading(null);
    }
  };

  const crumbs = [{ label: 'Marketing' }, { label: 'Media', to: '/marketing/media' }, { label: edit ? `#${id}` : 'New' }];
  if (edit && record.error) return (<><PageHead title="Edit media item" crumbs={crumbs} /><ErrorState error={record.error} onRetry={() => void record.refetch()} /></>);
  if (edit && (!record.data || loadedId !== id)) return (<><PageHead title="Edit media item" crumbs={crumbs} /><PawLoader layout="page" label="Opening the media item…" /></>);

  const item = edit ? record.data : undefined;
  const uploadsReady = item?.uploads_ready !== false;

  return (
    <>
      <PageHead title={edit ? 'Edit media item' : 'Add media item'} subtitle="Shown on the app’s News room page." crumbs={crumbs} />
      {item?.description_has_markup ? <p className={styles.notice} role="status">The old admin stored formatting in this description. Leave it untouched to keep it as it is; if you change it, type plain text (no &lt; or &gt;).</p> : null}
      <form onSubmit={(event) => void save(event)} noValidate className={styles.formLayout}>
        <div className={styles.cards}>
          <Card title="Item">
            <div className={styles.grid}>
              <div className={styles.wide}>
                <Field label="Title" required hint={`${form.name.length} of 500 characters`}>
                  {({ id: fieldId }) => <input id={fieldId} className={inputClassName} value={form.name} maxLength={500} onChange={(e) => set('name', e.target.value)} />}
                </Field>
              </div>
              <GiftCardDateField label="Publish date" value={form.publish_date} onChange={(value) => set('publish_date', value)} required />
              <Field label="Sort order" hint="A higher number is shown first.">
                {({ id: fieldId }) => (
                  <input id={fieldId} className={inputClassName} type="number" inputMode="numeric" min={0} max={1000000} step={1} value={form.sort_order ?? ''} placeholder="Next in line" onChange={(e) => set('sort_order', e.target.value === '' ? undefined : Number(e.target.value))} />
                )}
              </Field>
              <div className={styles.wide}>
                <Field label="Description" hint={`${form.description.length} of 20,000 characters`}>
                  {({ id: fieldId }) => <textarea id={fieldId} className={textareaClassName} rows={6} maxLength={20000} value={form.description} onChange={(e) => set('description', e.target.value)} />}
                </Field>
              </div>
              <Field label="Shown in the app">
                {({ id: fieldId }) => (
                  <select id={fieldId} className={selectClassName} value={form.enabled ? '1' : '0'} onChange={(e) => set('enabled', e.target.value === '1')}>
                    <option value="1">Shown</option>
                    <option value="0">Hidden</option>
                  </select>
                )}
              </Field>
            </div>
          </Card>

          <Card title="What “Read” opens">
            <fieldset className={styles.choice}>
              <legend className="visually-hidden">What Read opens</legend>
              <label><input type="radio" name="media-type" checked={form.media_type === 'link'} onChange={() => set('media_type', 'link')} />A link to the article</label>
              <label><input type="radio" name="media-type" checked={form.media_type === 'pdf'} onChange={() => set('media_type', 'pdf')} />An uploaded PDF</label>
            </fieldset>
            {form.media_type === 'link' ? (
              <Field label="Article link" hint="Starts with http:// or https://. Leave empty for no link.">
                {({ id: fieldId }) => <input id={fieldId} className={inputClassName} type="url" inputMode="url" autoComplete="off" maxLength={500} value={form.link} placeholder="https://" onChange={(e) => set('link', e.target.value)} />}
              </Field>
            ) : !edit ? (
              <p className={styles.hint}>Save the item first; the PDF is uploaded on the next screen.</p>
            ) : (
              <div className={styles.fileRow}>
                <FileText size={20} aria-hidden="true" />
                {item?.media_type === 'pdf' && item.url ? <a className={styles.fileName} href={item.url} target="_blank" rel="noopener noreferrer">{item.pdf_name}</a> : <span className={styles.fileName}>No PDF uploaded yet</span>}
                <label>
                  <span className="visually-hidden">Upload a PDF</span>
                  <input type="file" accept="application/pdf,.pdf" disabled={!uploadsReady || uploading !== null} onChange={(e) => { void upload('pdf', e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {uploading === 'pdf' ? <span role="status">Uploading…</span> : null}
              </div>
            )}
          </Card>

          <Card title="Picture">
            {!edit ? (
              <p className={styles.hint}>Save the item first; the picture is uploaded on the next screen.</p>
            ) : (
              <>
                <div className={styles.fileRow}>
                  {item?.image_url ? <img className={styles.preview} src={item.image_url} alt={item.image_alt || item.name} /> : <span className={styles.previewEmpty}><ImagePlus size={22} aria-hidden="true" /> No picture yet</span>}
                  <label>
                    <span className="visually-hidden">Upload a picture</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" disabled={!uploadsReady || uploading !== null} onChange={(e) => { void upload('image', e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  {uploading === 'image' ? <span role="status">Uploading…</span> : null}
                </div>
                <p className={styles.hint}>JPG, PNG or WEBP, up to 5 MB.{item?.image_name ? ` Current file: ${item.image_name}` : ''}</p>
                {!uploadsReady ? <p className={styles.notice} role="status">File uploads are not set up on this server yet, so the picture and PDF cannot be changed here. The other details can still be saved.</p> : null}
              </>
            )}
            <div className={styles.grid}>
              <Field label="Picture title" hint={`${form.image_title.length} of 100 characters`}>
                {({ id: fieldId }) => <input id={fieldId} className={inputClassName} maxLength={100} value={form.image_title} onChange={(e) => set('image_title', e.target.value)} />}
              </Field>
              <Field label="Picture description" hint="Read aloud by screen readers. Up to 100 characters.">
                {({ id: fieldId }) => <input id={fieldId} className={inputClassName} maxLength={100} value={form.image_alt} onChange={(e) => set('image_alt', e.target.value)} />}
              </Field>
            </div>
          </Card>
        </div>

        <div className={styles.actions}>
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void navigate('/marketing/media')}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>{edit ? 'Save item' : 'Add item'}</Button>
        </div>
      </form>
    </>
  );
}
