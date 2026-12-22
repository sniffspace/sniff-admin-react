import { PictureLoading } from '../builder/BuilderLoading';
import { PictureCrop } from '../builder/PictureCrop';
import { youtubeId } from './editorUrls';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, Copy, ImageUp, Lock, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import fieldStyles from '@/components/ui/Field.module.css';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { AppPageField, AppPageListField, AppPageListKey } from './api';
import { RichTextEditor } from './RichTextEditor';
import { blankBlock, blankEntry, convertBlock, copyOf, htmlToParagraphs, htmlToPoints, insertAfter, moveEntry, pointsToHtml, removeEntry, updateEntry, wordsOf } from './listOps';
import type { BlockKind, LocalBlock, LocalEntry } from './listOps';
import { blockName, entryName, manyOf, oneOf, theLabel } from './pageParts';
import type { Problems } from './pageParts';
import shared from './AppPages.module.css';
import styles from './PageBuilder.module.css';

/* Pages builder - the controls of the Properties panel: one for words, one for formatted writing, one
   for a picture, and the form of a card, row, step, team member or legal block, with the buttons that
   move, copy, delete and add it. */

/** What every control needs from the builder. */
export interface EditorActions {
  uploadProgress?:number|null;
  busy: boolean;
  uploadsReady: boolean;
  pictureSizes?: Record<string, { width: number; height: number }>;
  /** The address of a picture for the name held: a single picture is named with its field. */
  pictureUrl: (name: unknown, field?: AppPageField) => string | null;
  /**
   * Uploads a picture for the part at `uploadPath` and gives its new name to `apply`; a refusal is
   * shown at `problemPath`.
   */
  onPicture: (uploadPath: string, problemPath: string, file: File, apply: (name: string) => void) => void;
}

const LINK_HINT = 'Enter a page such as /about-us, an https:// address, mailto: or tel:.';

interface TextControlProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  max?: number;
  multiline?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

/** Plain words: a title, a label, a link address. */
export function TextControl({ label, value, onChange, error, hint, max, multiline, disabled, placeholder }: TextControlProps) {
  return (
    <Field label={label} error={error} hint={hint} fullWidth>
      {({ id, describedBy, invalid }) =>
        multiline ? (
          <textarea id={id} className={textareaClassName} rows={4} value={value} maxLength={max} disabled={disabled} placeholder={placeholder} aria-invalid={invalid} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value)} />
        ) : (
          <input id={id} type="text" className={inputClassName} value={value} maxLength={max} disabled={disabled} placeholder={placeholder} aria-invalid={invalid} aria-describedby={describedBy} onChange={(event) => onChange(event.target.value)} />
        )
      }
    </Field>
  );
}

interface RichControlProps {
  label: string;
  value: string;
  onChange: (html: string) => void;
  error?: string;
  hint?: string;
  mode?: 'full' | 'paragraphs' | 'list';
  disabled?: boolean;
}

/** Formatted writing: a description, a row's paragraphs, a list's points. Give it a `key` to start it again from new words. */
export function RichControl({ label, value, onChange, error, hint, mode, disabled }: RichControlProps) {
  const id = useId();
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={fieldStyles.field} role="group" aria-labelledby={`${id}-label`}>
      <p id={`${id}-label`} className={fieldStyles.label}>
        {label}
      </p>
      <RichTextEditor label={label} theLabel={theLabel(label)} value={value} onChange={onChange} describedBy={described} invalid={Boolean(error)} disabled={disabled} mode={mode} focusOnOpen={false} />
      {hint ? (
        <p id={`${id}-hint`} className={fieldStyles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className={fieldStyles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface PictureControlProps {
  label: string;
  iconSlot?: boolean;
  /** The picture's file name, shown when its address is not known. */
  name: string;
  url: string | null;
  originalName?: string;
  error?: string;
  lockReason?: string | null;
  actions: EditorActions;
  /** Called with the file chosen; absent when this picture can't be replaced. */
  onFile?: (file: File) => void;
  /** Puts the app's picture back; absent when it is the one shown. */
  onRemove?:()=>void;
  onReset?: () => void;
}

/** A picture: what it is now, and a button that replaces it. */
export function PictureControl({ label, iconSlot = false, name, originalName, url, error, lockReason, actions, onFile, onReset, onRemove }: PictureControlProps) {
  const id = useId();
  const [failedUrl, setFailedUrl] = useState('');
  const [loaded, setLoaded] = useState<{url:string;width:number;height:number} | null>(null);
  const dimensions = actions.pictureSizes?.[originalName ?? name] ?? (loaded?.url === url ? loaded : null);
  return (
    <div className={fieldStyles.field}>
      <p className={fieldStyles.label} id={`${id}-label`}>
        {label}
      </p>
      <div className={shared.picture}>
        {url ? <span className={shared.previewThumb}>
          {failedUrl === url ? <span className="text-muted">Picture unavailable</span> : <>
            <img key={url} className={shared.thumb} src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)}
              onLoad={event => {
                const image=event.currentTarget;
                if (image.naturalWidth && image.naturalHeight) setLoaded({url,width:image.naturalWidth,height:image.naturalHeight});
              }} />
            {loaded?.url !== url && <PictureLoading label="Loading picture" />}
          </>}
        </span> : <span className="text-muted">{iconSlot ? 'Original icon' : name || 'No picture'}</span>}
        {onFile ? (
          <div className={shared.pictureActions}>
            <label className={shared.fileChoose}>
              <ImageUp size={16} aria-hidden="true" />
              <span>{iconSlot ? (name ? 'Replace icon' : 'Upload icon') : (name ? 'Replace picture' : 'Upload picture')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                className="visually-hidden"
                aria-labelledby={`${id}-label`}
                aria-describedby={error ? `${id}-error` : `${id}-hint`}
                aria-invalid={Boolean(error)}
                disabled={actions.busy || !actions.uploadsReady}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) onFile(file);
                }}
              />
            </label>
            <PictureCrop key={url || name} url={url || ''} fileName={name} disabled={actions.busy || !actions.uploadsReady} limit={5} apply={onFile} />
            {onRemove && <button type="button" className={shared.smallButton} disabled={actions.busy} onClick={onRemove}>{iconSlot ? 'Restore original icon' : 'Remove picture'}</button>}
            {onReset ? (
              <button type="button" className={shared.smallButton} disabled={actions.busy} onClick={onReset}>
                <RotateCcw size={14} aria-hidden="true" /> Put back the app’s picture
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {onFile ? (
        <p id={`${id}-hint`} className={fieldStyles.hint}>
          {iconSlot ? <strong>Recommended size 96 × 96 px. </strong> : dimensions ? <strong>Recommended picture size: {dimensions.width} × {dimensions.height} px. </strong> : null}
          {!actions.uploadsReady ? 'Picture uploads are not set up on this server yet. The words can still be changed.'
            : iconSlot ? 'JPG, PNG or WEBP up to 5 MB. The entire icon will fit inside the square.'
            : 'JPG, PNG or WEBP, up to 5 MB. It is shaped to the size of the one it replaces.'}
        </p>
      ) : (
        <p className={shared.locked}>
          <Lock size={14} aria-hidden="true" />
          <span>{lockReason || 'This picture can’t be changed here.'}</span>
        </p>
      )}
      {error ? (
        <p id={`${id}-error`} className={fieldStyles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const BLOCK_KINDS: BlockKind[] = ['heading', 'paragraph', 'bullets', 'ordered_list'];

export interface EntryPanelProps {
  field: AppPageListField;
  list: (LocalEntry | LocalBlock)[];
  entry: LocalEntry | LocalBlock;
  index: number;
  problems: Problems;
  actions: EditorActions;
  /** Replaces the whole list. */
  onList: (list: (LocalEntry | LocalBlock)[]) => void;
  /** Chooses another entry of the list, or (null) the section when none is left to choose. */
  onPick: (id: string | null) => void;
}

/** The buttons that move, copy, delete and add an entry, with the reason when one is off. */
function EntryTools({ field, list, entry, index, actions, onList, onPick }: EntryPanelProps) {
  const [asking, setAsking] = useState(false);
  const one = oneOf(field);
  const full = field.max !== null && list.length >= field.max;
  const last = list.length <= field.min;
  const off = actions.busy;
  const add = (made: LocalEntry | LocalBlock) => {
    onList(insertAfter(list, entry._id, made));
    onPick(made._id);
  };
  if (field.fixed)
    return (
      <p className={shared.locked}>
        <Lock size={14} aria-hidden="true" />
        <span>
          The {manyOf(field)} here can’t be added, removed or moved without an app release. Their words and pictures can be changed.
        </span>
      </p>
    );
  return (
    <div className={styles.tools}>
      <div className={styles.toolRow} role="group" aria-label={`Move, copy or delete this ${one}`}>
        <Button size="sm" icon={<ArrowUp size={16} aria-hidden="true" />} disabled={off || index === 0} onClick={() => onList(moveEntry(list, entry._id, -1))}>
          Move up
        </Button>
        <Button size="sm" icon={<ArrowDown size={16} aria-hidden="true" />} disabled={off || index === list.length - 1} onClick={() => onList(moveEntry(list, entry._id, 1))}>
          Move down
        </Button>
        <Button size="sm" icon={<Copy size={16} aria-hidden="true" />} disabled={off || full} onClick={() => add(copyOf(entry))}>
          Duplicate
        </Button>
        <Button size="sm" variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} disabled={off || last} onClick={() => setAsking(true)}>
          Delete
        </Button>
      </div>
      {field.of === 'block' ? (
        <div className={styles.toolRow} role="group" aria-label="Add a block after this one">
          <span className={styles.toolLabel}>Add after this:</span>
          {BLOCK_KINDS.map((kind) => (
            <Button key={kind} size="sm" icon={<Plus size={16} aria-hidden="true" />} disabled={off || full} onClick={() => add(blankBlock(kind))}>
              {blockName(kind)}
            </Button>
          ))}
        </div>
      ) : (
        <div className={styles.toolRow}>
          <Button size="sm" icon={<Plus size={16} aria-hidden="true" />} disabled={off || full} onClick={() => add(blankEntry(field, entry as LocalEntry))}>
            Add a {one} after this
          </Button>
        </div>
      )}
      {full && field.max !== null ? <p className={fieldStyles.hint}>{field.of === 'block' ? `A text can have up to ${field.max.toLocaleString('en-AU')} blocks.` : `There can be up to ${field.max} ${manyOf(field)}.`}</p> : null}
      {last ? <p className={fieldStyles.hint}>{field.of === 'block' ? 'Keep at least one block in the text.' : `Keep at least one ${one}. To hide the ${manyOf(field)}, switch the section off instead.`}</p> : null}
      <ConfirmDialog
        open={asking}
        title={`Delete this ${one}?`}
        message={`“${entryName(field, entry, index, wordsOf)}” is taken out of the draft. The app changes only when you publish.`}
        confirmLabel="Delete"
        tone="danger"
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          const next = list[index + 1] ?? list[index - 1];
          onList(removeEntry(list, entry._id));
          onPick(next ? next._id : null);
        }}
      />
    </div>
  );
}

/** The form of one block of a legal text. */
function BlockForm({ field, list, entry, index, problems, actions, onList }: EntryPanelProps) {
  const block = entry as LocalBlock;
  const typeId = useId();
  const at = `${field.path}/${index}`;
  const set = (next: LocalBlock) => onList(updateEntry(list as LocalBlock[], block._id, () => next));
  const pointProblem = Object.keys(problems).find((key) => key.startsWith(`${at}/items/`));
  const error = problems[at] ?? (pointProblem ? `Point ${Number(pointProblem.split('/').pop()) + 1}: ${problems[pointProblem]}` : undefined);
  let control: ReactNode;
  if (block.type === 'heading')
    control = <TextControl label="Heading" value={block.text} max={300} error={error} disabled={actions.busy} onChange={(text) => set({ ...block, text })} />;
  else if (block.type === 'paragraph')
    control = <RichControl key={block._id} label="Paragraph" mode="paragraphs" value={block.html} error={error} disabled={actions.busy} onChange={(html) => set({ ...block, html })} />;
  else
    control = (
      <RichControl
        // The editor starts again when the list changes kind, so it shows numbers or dots as chosen.
        key={`${block._id}:${block.type}`}
        label="Points"
        mode="list"
        value={pointsToHtml(block.items, block.type === 'ordered_list')}
        error={error}
        hint="Press Enter for the next point. A point can be made a sub-point with the arrow button."
        disabled={actions.busy}
        onChange={(html) => set({ ...block, items: htmlToPoints(html) })}
      />
    );
  return (
    <>
      <div className={fieldStyles.field}>
        <label htmlFor={typeId} className={fieldStyles.label}>
          Block type
        </label>
        <select id={typeId} className={selectClassName} value={block.type} disabled={actions.busy} onChange={(event) => set(convertBlock(block, event.target.value as BlockKind))}>
          {BLOCK_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {blockName(kind)}
            </option>
          ))}
        </select>
      </div>
      {control}
    </>
  );
}

/** The control for one key of a card, row, step or team member. */
function KeyControl({ spec, field, list, entry, index, problems, actions, onList }: EntryPanelProps & { spec: AppPageListKey }) {
  const item = entry as LocalEntry;
  const id = useId();
  const at = `${field.path}/${index}/${spec.key}`;
  const error = problems[at];
  const set = (value: string | string[]) => onList(updateEntry(list as LocalEntry[], item._id, (old) => ({ ...old, [spec.key]: value })));
  const raw = item[spec.key];
  const words = typeof raw === 'string' ? raw : '';
  const optional = spec.required ? undefined : 'Optional.';
  if (spec.kind === 'number') return null;
  if (spec.kind === 'picture') {
    const iconSlot = spec.key === 'icon_url';
    const origin = item.origin ?? (iconSlot && field.value.length ? 0 : null);
    const canUpload = !spec.locked && origin !== null;
    return (
      <PictureControl
        label={iconSlot ? 'Icon' : spec.label}
        iconSlot={iconSlot}
        name={words}
        originalName={typeof item.origin === 'number' ? String((field.value[item.origin] as LocalEntry | undefined)?.[spec.key] ?? words) : words}
        url={actions.pictureUrl(words)}
        error={error}
        lockReason={spec.lock_reason}
        actions={actions}
        onRemove={!spec.locked && words?()=>set(''):undefined}
        onFile={canUpload ? (file) => actions.onPicture(`${field.path}/${origin}/${spec.key}`, at, file, set) : undefined}
      />
    );
  }
  if (spec.kind === 'choice') return <div className={fieldStyles.field}>
    <label htmlFor={id} className={fieldStyles.label}>{spec.label}</label>
    <select id={id} className={selectClassName} value={words || 'auto'} disabled={actions.busy} onChange={e=>set(e.target.value)}>
      <option value="auto">Automatic (alternate)</option><option value="left">Left</option><option value="right">Right</option>
    </select><p className={fieldStyles.hint}>On phones the picture and text stack vertically.</p>
  </div>;
  if (spec.kind === 'icon') return null;
  if (spec.key === 'youtube_url') {
    const valid = youtubeId(words);
    return <div className={styles.videoAddress}>
      <TextControl label="YouTube URL" value={words} max={spec.max ?? 500} error={error}
        hint="Paste a YouTube watch, share or Shorts link. The preview updates as you edit."
        placeholder="https://youtu.be/…" disabled={actions.busy} onChange={set} />
      {valid && <span role="status">Video selected · {valid}</span>}
    </div>;
  }
  if (spec.kind === 'link') return <TextControl label={spec.label} value={words} max={spec.max ?? 500} error={error} hint={`${LINK_HINT}${spec.required ? '' : ' Leave it empty for no link.'}`} placeholder="/faq" disabled={actions.busy} onChange={set} />;
  if (spec.kind === 'paragraphs')
    return (
      <RichControl
        key={item._id}
        label={spec.label}
        mode="paragraphs"
        value={Array.isArray(raw) ? raw.join('') : ''}
        error={error}
        hint="Press Enter for the next paragraph."
        disabled={actions.busy}
        onChange={(html) => set(htmlToParagraphs(html))}
      />
    );
  if (spec.format === 'html') return <RichControl key={item._id} label={spec.label} value={words} error={error} hint={optional} disabled={actions.busy} onChange={set} />;
  return <TextControl label={spec.label} value={words} max={spec.max} multiline={spec.multiline} error={error} hint={optional} disabled={actions.busy} onChange={set} />;
}

/**
 * The Properties panel for one entry of a list: its form, then the buttons that move, copy, delete and add.
 *
 * @param {EntryPanelProps} props - The list, the entry chosen and what changing it calls.
 * @returns {JSX.Element} The form.
 */
export function EntryPanel(props: EntryPanelProps) {
  const { field, index, problems } = props;
  const own = field.of === 'object' ? problems[`${field.path}/${index}`] : undefined;
  if (field.locked)
    return (
      <p className={shared.locked}>
        <Lock size={14} aria-hidden="true" />
        <span>{field.lock_reason || 'This can’t be changed here.'}</span>
      </p>
    );
  return (
    <>
      {own ? (
        <p className={fieldStyles.error} role="alert">
          {own}
        </p>
      ) : null}
      {field.of === 'object' && <div className={styles.itemPicker}>
        <label>{field.entry} {index + 1} of {props.list.length}
          <select className={selectClassName} disabled={props.actions.busy} value={props.entry._id} onChange={event => props.onPick(event.target.value)}>
            {props.list.map((item, i) => <option key={item._id} value={item._id}>{i + 1}. {entryName(field, item, i, wordsOf)}</option>)}
          </select>
        </label>
        <Button size="sm" variant="ghost" onClick={() => props.onPick(null)}>All {manyOf(field)}</Button>
      </div>}
      {field.of === 'block' ? <BlockForm {...props} /> : (field.keys ?? []).map((spec) => <KeyControl key={spec.key} {...props} spec={spec} />)}
      <EntryTools {...props} />
    </>
  );
}

export { LINK_HINT };
