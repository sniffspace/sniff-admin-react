import {TableGridEditor} from './TableGridEditor';
import {BuilderPictureField} from './BuilderPictureField';
import { useId } from 'react';
import { Button } from '@/components/ui';
import { RichTextEditor } from '../app-pages/RichTextEditor';
import type { BlockField } from './api';
import styles from './Builder.module.css';

interface Props { onRemovePicture?:()=>void; fields: Record<string, BlockField>; values: Record<string, unknown>; change: (value: Record<string, unknown>) => void }

/** Draws the controls declared by the server, including repeatable groups and rich text. */
export function BlockFields({ fields, values, change, onRemovePicture }: Props) {
  const group = useId();
  function set(key: string, value: unknown) {
    const next = { ...values };
    if (value === '' || value === undefined) delete next[key];
    else next[key] = value;
    change(next);
  }
  return <div className={styles.form}>{Object.entries(fields).map(([key, field]) => {
    const label = field.label.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
    const id = group + '-' + key;
    const value = values[key];
    const text = typeof value === 'string' ? value : '';
    if (key === 'rows' && field.kind==='items' && field.fields?.cells?.kind === 'strings') {
      const spec=field.fields.cells;
      const rows=Array.isArray(value) ? value.map(row=>({cells:Array.isArray(row?.cells)?row.cells.map(String):[]})) : [];
      return <TableGridEditor key={key} rows={rows} change={next=>set(key,next)} maxRows={field.max ?? 200} maxColumns={spec.maxCount ?? 20} maxLength={spec.max ?? 1000}/>;
    }
    if (field.kind === 'picture') return <BuilderPictureField key={key} label={label} value={text} onRemove={key==='src'?onRemovePicture:undefined} change={src=>set(key,src)}/>;
    if (field.kind === 'rich') return <div key={key}><RichTextEditor label={label} theLabel={field.label} value={text} focusOnOpen={false} onChange={(html) => set(key, html)} /></div>;
    if (field.kind === 'bool') return <label key={key} className={styles.check}><input type="checkbox" checked={value === true} onChange={(e) => set(key, e.target.checked)} />{label}</label>;
    if (field.kind === 'items' || field.kind === 'strings') {
      const list: unknown[] = Array.isArray(value) ? value : [];
      const limit = (field.kind === 'strings' ? field.maxCount : field.max) ?? 1;
      const update = (i: number, v: unknown) => set(key, list.map((item, index) => index === i ? v : item));
      return <fieldset key={key}><legend>{label}</legend>{list.map((item, i) => <div key={i} className={styles.item}>
        {field.kind === 'strings'
          ? <label>{label} {i + 1}<input maxLength={field.max} value={typeof item === 'string' ? item : ''} onChange={(e) => update(i, e.target.value)} /></label>
          : <BlockFields fields={field.fields ?? {}} values={typeof item === 'object' && item !== null ? item as Record<string, unknown> : {}} change={(v) => update(i, v)} />}
        <Button size="sm" variant="ghost" aria-label={`Remove item ${i + 1} from ${label}`} onClick={() => set(key, list.filter((_, index) => index !== i))}>Remove item</Button>
      </div>)}<Button size="sm" variant="secondary" disabled={list.length >= limit} onClick={() => set(key, [...list, field.kind === 'strings' ? '' : {}])}>Add item</Button></fieldset>;
    }
    return <div key={key} className={styles.field}><label htmlFor={id}>{label}</label>
      {field.kind === 'choice' ? <select id={id} value={text} onChange={(e) => set(key, e.target.value)}><option value="">Default</option>{field.values?.map((v) => <option key={v} value={v}>{key==='image_position' ? (v==='auto'?'Automatic (alternate)':v==='left'?'Left':'Right') : v.replaceAll('_', ' ')}</option>)}</select>
        : field.kind === 'int' ? <input id={id} type="number" min={field.min} max={field.max} value={typeof value === 'number' ? value : ''} onChange={(e) => set(key, e.target.value === '' ? undefined : Number(e.target.value))} />
        : field.kind === 'text' && (field.max ?? 0) > 300 ? <textarea id={id} rows={4} maxLength={field.max} value={text} onChange={(e) => set(key, e.target.value)} />
        : <input id={id} maxLength={field.max ?? (field.kind === 'pattern' ? 100 : 2000)} value={text} onChange={(e) => set(key, e.target.value)} />}
    </div>;
  })}</div>;
}
