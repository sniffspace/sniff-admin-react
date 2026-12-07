import { useEffect, useId, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { Camera, ImagePlus, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { PHOTO_ACCEPT, photoFileError } from '@/lib/photo';
import { PhotoCropDialog } from './PhotoCropDialog';
import styles from './PhotoField.module.css';

export interface PhotoFieldProps {
  /** What the picker is called (the app's words: "Add dog photo"). */
  label: string;
  /** The line under the label (the app's words: "Upload dog photo"). */
  hint?: string;
  /** The photo saved now, if there is one. */
  current: string | null;
  /** The new, cropped photo waiting for Save, or null. */
  file: File | null;
  /** Called with the cropped photo, or null when the new photo is put aside. */
  onChange: (file: File | null) => void;
  /** The message under the photo (a refused file, or the server's answer). */
  error?: string;
  /** Called when a chosen file is refused on the screen, or with null when a usable file is chosen. */
  onError: (message: string | null) => void;
  /** Whose photo it is, for the picture's description ("Bella"). */
  name: string;
  /** A round preview and a round crop guide (a profile photo), as the app shows it. */
  round?: boolean;
  /** The crop dialog's title ("Crop dog photo"). */
  cropTitle?: string;
  disabled?: boolean;
}

/**
 * One photo, chosen the way the app chooses it (owner, 3 Dec 2026: "image upload concept ... same new system"):
 * click the picture or drop a file on it, the file is checked on the screen (type, size), cropped to a square in
 * the crop dialog, and shown at once; it is sent with the form's Save, so nothing is stored until then and the
 * new photo can be put aside before saving.
 *
 * @param {PhotoFieldProps} props - The saved photo, the waiting one and what to do on a change.
 * @returns {JSX.Element} The photo, its buttons, its message and, while cropping, the crop dialog.
 */
export function PhotoField({ label, hint, current, file, onChange, error, onError, name, round = false, cropTitle = 'Crop photo', disabled }: PhotoFieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [broken, setBroken] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /**
   * Checks a chosen file and, when it can be used, opens the crop dialog with it.
   *
   * @param {File | undefined} chosen - The file picked or dropped.
   * @returns {void}
   */
  const choose = (chosen: File | undefined) => {
    if (!chosen || disabled) return;
    const refused = photoFileError(chosen);
    onError(refused);
    if (!refused) setPending(chosen);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    choose(event.dataTransfer.files?.[0]);
  };

  const shown = preview || current;
  const showPicture = Boolean(shown) && shown !== broken;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <div className={styles.field}>
      <div className={`${styles.drop} ${over ? styles.over : ''} ${error ? styles.invalid : ''}`}
        onDragOver={(event) => { if (!disabled) { event.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)} onDrop={onDrop}>
        <button type="button" className={`${styles.picture} ${round ? styles.round : ''}`} disabled={disabled}
          aria-label={shown ? `Replace the photo of ${name || 'this record'}` : label} aria-describedby={[hintId, error ? errorId : ''].filter(Boolean).join(' ')}
          onClick={() => inputRef.current?.click()}>
          {showPicture ? <img src={shown ?? undefined} alt={name ? `${name}` : ''} onError={() => setBroken(shown)} /> : <Camera size={34} aria-hidden="true" />}
        </button>
        <div className={styles.text}>
          <span className={styles.label}>{label}</span>
          <span id={hintId} className={styles.hint}>{hint ? `${hint}. ` : ''}JPG, PNG or WEBP, up to 10 MB. Drop a file here or choose one; you can crop it before it is saved.</span>
          <span className={styles.actions}>
            <Button type="button" size="sm" variant="secondary" disabled={disabled} icon={<ImagePlus size={16} aria-hidden="true" />} onClick={() => inputRef.current?.click()}>
              {shown ? 'Replace photo' : 'Choose photo'}
            </Button>
            {file ? (
              <Button type="button" size="sm" variant="ghost" disabled={disabled} icon={<Undo2 size={16} aria-hidden="true" />} onClick={() => { onChange(null); onError(null); }}>
                {current ? 'Keep the saved photo' : 'Remove new photo'}
              </Button>
            ) : null}
          </span>
          {file ? <span className={styles.ready} role="status">New photo ready. It is saved when you press Save.</span> : null}
        </div>
        <input ref={inputRef} type="file" accept={PHOTO_ACCEPT} className="visually-hidden" tabIndex={-1} aria-hidden="true" disabled={disabled}
          onChange={(event) => { choose(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      {error ? <p id={errorId} className={styles.error} role="alert">{error}</p> : null}
      <PhotoCropDialog file={pending} title={cropTitle} round={round} onCancel={() => setPending(null)}
        onCrop={(cropped) => { setPending(null); setBroken(null); onChange(cropped); }} />
    </div>
  );
}
