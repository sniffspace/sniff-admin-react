import { VideoFields } from './VideoFields';
import { linkAddress, validAddress } from './linkAddress';
import {TableGridEditor} from './TableGridEditor';
import {BuilderPictureField} from './BuilderPictureField';
import { IconField } from './IconField';
import { useId } from 'react';
import { Button } from '@/components/ui';
import { RichTextEditor } from '../app-pages/RichTextEditor';
import type { BlockField } from './api';
import type { MediaPicture } from './pictures';
import { ListField } from './ListField';
import { SettingSwitch } from './SettingSwitch';
import styles from './BlockFields.module.css';

interface Props { /** Said in place of the form when the block has nothing to fill in. */ emptyNote?: string; onRemovePicture?:()=>void; fields: Record<string, BlockField>; values: Record<string, unknown>; change: (value: Record<string, unknown>) => void }

const CHOICES: Record<string, string> = {
  equal: 'Equal widths', 'narrow-left': 'Narrow left, wide right', 'wide-left': 'Wide left, narrow right',
  auto: 'Automatic (alternate)', text: 'Text only',
};
/** Says a stored choice in plain words: "completed_bookings" reads "Completed bookings". */
const choiceName = (value: string) => CHOICES[value] ?? value.replace(/[_-]/g, ' ').replace(/^./, letter => letter.toUpperCase());
const LEVELS = ['Heading 1 (largest)', 'Heading 2', 'Heading 3', 'Heading 4', 'Heading 5', 'Heading 6 (smallest)'];

/** Draws the controls declared by the server, including repeatable groups and rich text. */
export function BlockFields({ fields, values, change, onRemovePicture, emptyNote }: Props) {
  const group = useId();
  if (fields.src?.kind === 'video' && fields.video_id) return <VideoFields values={values} change={change} />;
  function set(key: string, value: unknown) {
    const next = { ...values };
    if (value === '' || value === undefined) delete next[key];
    else next[key] = value;
    change(next);
  }
  /**
   * Changes a picture. Its description comes along from the media library unless one was typed here.
   *
   * @param key - The picture's own field.
   * @param src - The new address, or nothing when the picture is removed.
   * @param picture - The library's record, when the picture came from there.
   */
  function setPicture(key: string, src: string, picture?: MediaPicture) {
    const alt = key === 'src' && fields.alt && !values.alt && picture?.alt_text;
    if (src && alt) change({ ...values, [key]: src, alt });
    else set(key, src);
  }
  if (emptyNote && !Object.keys(fields).length) return <p className={styles.none}>{emptyNote}</p>;
  return <div className={styles.form}>{Object.entries(fields).map(([key, field]) => {
    const label = field.label.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
    const id = group + '-' + key;
    const value = values[key];
    const text = typeof value === 'string' ? value : '';
    // Some fields are needed only while another is empty (a picture's description, unless it is decorative).
    const must = Boolean(field.required) && !(field.unless && values[field.unless]);
    // The mark is drawn by the stylesheet, so the label's own words stay exactly the field's name.
    const mark = must ? styles.must : undefined;
    if (key === 'limit' && field.kind === 'int') {
      const minimum = field.min ?? 1;
      const maximum = field.max ?? Number.MAX_SAFE_INTEGER;
      /**
       * Keeps old list sizes within the range supported by the current feed.
       *
       * @param size - The stored or newly entered count.
       * @returns The supported number of items.
       */
      const count = (size: number) => Math.min(maximum, Math.max(minimum, Math.trunc(size)));
      return <div key={key} className={styles.field}>
        <label htmlFor={id}>{label}</label>
        <input id={id} type="number" min={minimum} max={field.max} step={1}
          value={typeof value === 'number' ? count(value) : ''}
          onChange={event => set(key, event.target.value === '' ? undefined : count(event.target.valueAsNumber))} />
      </div>;
    }
    if (key === 'level' && field.kind === 'int') {
      return <div key={key} className={styles.field}>
        <label htmlFor={id}>{label}</label>
        <select id={id} value={typeof value === 'number' ? value : ''} onChange={event => set(key, event.target.value === '' ? undefined : Number(event.target.value))}>
          <option value="">Default</option>
          {LEVELS.slice((field.min ?? 1) - 1, field.max ?? 6).map((name, index) => <option key={name} value={(field.min ?? 1) + index}>{name}</option>)}
        </select>
      </div>;
    }
    if (key === 'rows' && field.kind==='items' && field.fields?.cells?.kind === 'strings') {
      const spec=field.fields.cells;
      const rows=Array.isArray(value) ? value.map(row=>({cells:Array.isArray(row?.cells)?row.cells.map(String):[]})) : [];
      return <TableGridEditor key={key} rows={rows} change={next=>set(key,next)} maxRows={field.max ?? 200} maxColumns={spec.maxCount ?? 20} maxLength={spec.max ?? 1000}/>;
    }
    if (field.kind === 'link') {
      const invalid = !validAddress(text);
      return <div key={key} className={styles.field}>
        <label htmlFor={id} className={mark}>{label}{field.required ? '' : ' (optional)'}</label>
        <input id={id} required={must} inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={2000} value={text}
          placeholder="/about-us or https://example.com" aria-invalid={invalid} aria-describedby={id+'-hint'}
          onChange={e=>set(key,e.target.value)} onBlur={e=>{const clean=linkAddress(e.currentTarget.value);if(clean!==text)set(key,clean);}}/>
        <small id={id+'-hint'}>{invalid ? 'Check the link. Use a site path, a secure web address, an email link, a phone link or a section anchor.'
          : field.required ? 'Choose where visitors go when they select this item.' : 'Leave blank to keep this item unlinked.'}</small>
        {!field.required && text && <Button size="sm" variant="ghost" onClick={()=>set(key,'')}>Remove link</Button>}
      </div>;
    }
    // The server names the Icon block's one pattern field this way; the visitor app draws only its own icon set.
    if (field.kind === 'pattern' && field.label === 'the icon') return <IconField key={key} label={label} value={text} required={must} change={name => set(key, name)} />;
    if (field.kind === 'picture') return <BuilderPictureField key={key} label={label} value={text} onRemove={key==='src'?onRemovePicture:undefined} change={(src, picture) => setPicture(key, src, picture)}/>;
    if (field.kind === 'rich') return <div key={key}><RichTextEditor label={label} theLabel={field.label} value={text} focusOnOpen={false} onChange={(html) => set(key, html)} /></div>;
    if (field.kind === 'bool') return <SettingSwitch key={key} label={label} on={value === true} change={(on) => set(key, on)} />;
    if (field.kind === 'items' || field.kind === 'strings')
      return <ListField key={key} id={id} label={label} field={field} value={value} change={next => set(key, next)}
        entry={(entryValues, update) => <BlockFields fields={field.fields ?? {}} values={entryValues} change={update} />} />;
    return <div key={key} className={styles.field}><label htmlFor={id} className={mark}>{label}</label>
      {field.kind === 'choice' ? <select id={id} required={must} value={text} onChange={(e) => set(key, e.target.value)}><option value="">Default</option>{field.values?.map((v) => <option key={v} value={v}>{choiceName(v)}</option>)}</select>
        : field.kind === 'int' ? <input id={id} type="number" required={must} min={field.min} max={field.max} value={typeof value === 'number' ? value : ''} onChange={(e) => set(key, e.target.value === '' ? undefined : Number(e.target.value))} />
        : field.kind === 'text' && (field.max ?? 0) > 300 ? <textarea id={id} required={must} rows={4} maxLength={field.max} value={text} onChange={(e) => set(key, e.target.value)} />
        : <input id={id} required={must} maxLength={field.max ?? (field.kind === 'pattern' ? 100 : 2000)} value={text} onChange={(e) => set(key, e.target.value)} />}
    </div>;
  })}</div>;
}
