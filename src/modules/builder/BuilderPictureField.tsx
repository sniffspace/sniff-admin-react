import { createContext, useContext, useRef, useState, type DragEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ImageOff, ImagePlus, Images, Trash2, Upload } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import { MediaGallery } from './MediaGallery';
import { PICTURE_TYPES, pictureUrl, uploadPicture, type MediaPicture } from './pictures';
import { PictureLoading } from './BuilderLoading';
import { PictureCrop } from './PictureCrop';
import { UploadProgress } from './UploadProgress';
import styles from './PictureField.module.css';

export const PictureBase = createContext<string | null>(null);

interface Props {
  label: string;
  value: string;
  /** Called with the new address, and with the library's record when the picture came from there. */
  change: (url: string, picture?: MediaPicture) => void;
  /** Used in place of an empty address when removing means more than clearing the field. */
  onRemove?: () => void;
  /** Names the picture that is shown while none has been chosen, such as a card's original artwork. */
  fallbackLabel?: string;
}

/**
 * Lets an editor upload, choose, replace or remove one picture. A file can also be dropped on it.
 *
 * @param props - The field's name, the saved address, and what a change does.
 * @returns The picture as it is now, with its buttons, and the media library while it is open.
 */
export function BuilderPictureField({ label, value, change, onRemove, fallbackLabel }: Props) {
  const base = useContext(PictureBase);
  const cache = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const flight = useRef(false);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(0);
  const [error, setError] = useState('');
  const [size, setSize] = useState<{ url: string; width: number; height: number } | null>(null);
  const [broken, setBroken] = useState('');
  const url = pictureUrl(base, value);
  const shown = url !== '' && broken !== url;
  const hasPicture = Boolean(value || fallbackLabel);
  const name = value ? value.split('/').at(-1) : fallbackLabel;
  const action = hasPicture ? 'Replace picture' : 'Upload picture';

  /**
   * Uses a picture from the library or from an upload.
   *
   * @param picture - The library's record.
   */
  function choose(picture: MediaPicture) {
    change(picture.url, picture);
    setOpen(false);
    setError('');
  }

  /**
   * Sends one file. A second one is ignored while the first is on its way.
   *
   * @param file - The file chosen or dropped, if there is one.
   * @returns When the upload has finished or its problem is shown.
   */
  async function upload(file?: File) {
    if (!file || flight.current) return;
    flight.current = true;
    setBusy(true);
    setProgress(0);
    setError('');
    try {
      choose(await uploadPicture(file, setProgress));
      void cache.invalidateQueries({ queryKey: ['builder-picture-library'] });
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The picture could not be uploaded.');
    } finally {
      flight.current = false;
      setBusy(false);
    }
  }

  const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer.types ?? []).includes('Files');
  return <fieldset className={styles.field} data-over={over || undefined}
    onDragOver={event => { if (!carriesFiles(event)) return; event.preventDefault(); setOver(true); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
    onDrop={event => {
      setOver(false);
      const file = event.dataTransfer.files?.[0];
      if (!file) return;
      event.preventDefault();
      void upload(file);
    }}>
    <legend>{label}</legend>
    <div className={styles.picture}>
    {shown
      ? <div className={styles.frame}><img src={url} alt="" onError={() => setBroken(url)} onLoad={event => {
        const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
        if (width) setSize({ url, width, height });
      }} />
        {size?.url !== url && <PictureLoading label="Loading picture" />}
      </div>
      : <div className={styles.frame} data-empty="">
        {broken && broken === url ? <ImageOff size={22} aria-hidden="true" /> : <ImagePlus size={22} aria-hidden="true" />}
        {name && <strong>{name}</strong>}
        <span>{broken && broken === url ? 'This picture could not be shown.' : value || fallbackLabel ? 'No preview here.' : 'Drop a picture here, or choose one below.'}</span>
      </div>}
      {hasPicture && <button type="button" className={styles.remove} disabled={busy} aria-label="Remove picture" title="Remove picture"
        onClick={() => { if (onRemove) onRemove(); else change(''); }}><Trash2 size={16} aria-hidden="true" /></button>}
    </div>
    {shown && <p className={styles.about}>
      <span title={name}>{name}</span>
      {size?.url === url && <span>{size.width} × {size.height} px</span>}
    </p>}
    <div className={styles.tools}>
      <Button size="sm" icon={<Upload size={15} aria-hidden="true" />} loading={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : hasPicture ? 'Replace' : 'Upload'}</Button>
      <Button size="sm" icon={<Images size={15} aria-hidden="true" />} disabled={busy} onClick={() => setOpen(true)}>Media library</Button>
      <PictureCrop key={url} url={url} disabled={busy} apply={file=>void upload(file)} />
      <input ref={input} type="file" className="visually-hidden" tabIndex={-1} aria-label={action} accept={PICTURE_TYPES} disabled={busy}
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void upload(file); }} />
    </div>
    {busy && <UploadProgress value={progress} />}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <Modal open={open} size="lg" title="Media library" onClose={() => setOpen(false)}><MediaGallery choose={choose} /></Modal>
  </fieldset>;
}
