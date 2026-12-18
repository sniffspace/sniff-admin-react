import { useContext, useState, type ReactNode } from 'react';
import { Images, Plus } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui';
import type { BlockField } from './api';
import { oneOfMany } from './blockIcons';
import { PictureBase } from './BuilderPictureField';
import { cardDrag, movedItems } from '../app-pages/cardOrder';
import { ListItem } from './ListItem';
import { MediaGallery } from './MediaGallery';
import { pictureUrl, type MediaPicture } from './pictures';
import { useOpenItem } from './useOpenItem';
import styles from './BlockFields.module.css';

type Entry = Record<string, unknown>;

interface Props {
  id: string;
  label: string;
  field: BlockField;
  value: unknown;
  change: (next: unknown[]) => void;
  /** Draws the fields of one entry that holds more than plain words. */
  entry: (values: Entry, update: (next: Entry) => void) => ReactNode;
}

/**
 * The words and the picture an entry is known by while it is folded.
 *
 * @param values - What the entry holds.
 * @param fields - The entry's fields, as the server lists them.
 * @returns Its first words and its first picture, when it has them.
 */
function known(values: Entry, fields: NonNullable<BlockField['fields']>) {
  const first = (...kinds: string[]) => Object.entries(fields)
    .map(([key, field]) => (kinds.includes(field.kind) && typeof values[key] === 'string' ? (values[key] as string).replace(/<[^>]*>/g, ' ').trim() : ''))
    .find(Boolean) ?? '';
  return { words: first('text', 'rich', 'pattern'), picture: first('picture') };
}

/**
 * A list whose entries can be added, changed, moved, copied and removed. Entries of several fields are
 * folded under their own words, and one is open at a time.
 *
 * @param props - The list's field, its entries, and what a change does.
 * @returns The entries with their buttons, and the button that adds one.
 */
export function ListField({ id, label, field, value, change, entry }: Props) {
  const base = useContext(PictureBase);
  const list: unknown[] = Array.isArray(value) ? value : [];
  const plain = field.kind === 'strings';
  const fields = field.fields ?? {};
  const folds = !plain && Object.keys(fields).length > 1;
  const pictureKey = Object.keys(fields).find(key => fields[key]?.kind === 'picture');
  const items = useOpenItem(list.length);
  const [library, setLibrary] = useState(false);
  const limit = (plain ? field.maxCount : field.max) ?? 1;
  const full = list.length >= limit;
  const one = oneOfMany(label);
  const update = (at: number, next: unknown) => change(list.map((item, index) => (index === at ? next : item)));
  const move = (from: number, by: -1 | 1) => {
    const next = list.slice();
    next.splice(from + by, 0, ...next.splice(from, 1));
    change(next);
    items.moved(from, by);
  };
  // The copy is its own value: changing it must never change the item it came from.
  const copy = (at: number) => {
    change([...list.slice(0, at + 1), JSON.parse(JSON.stringify(list[at] ?? '')), ...list.slice(at + 1)]);
    items.show(at + 1);
  };
  /**
   * Puts pictures from the library at the end of the list, each with the description it has there.
   *
   * @param pictures - The pictures, in the order they were picked.
   */
  const addPictures = (pictures: MediaPicture[]) => {
    change([...list, ...pictures.map(picture => ({ [pictureKey!]: picture.url, ...(fields.alt && picture.alt_text ? { alt: picture.alt_text } : {}) }))].slice(0, limit));
    setLibrary(false);
  };
  return <fieldset className={styles.list}><legend>{label}</legend>
    {!list.length && <p className={styles.none}>Nothing here yet.</p>}
    {list.map((item, at) => {
      const values = typeof item === 'object' && item !== null ? item as Entry : {};
      const { words, picture } = folds ? known(values, fields) : { words: '', picture: '' };
      const title = one + ' ' + (at + 1);
      const drag = cardDrag(id,String(at),list.length < 2 ? undefined : intent => {
        const changed = movedItems(list,intent);
        if (!changed) return;
        change(changed.next);
        const open = items.open;
        if (open === null) return;
        const {from,to} = changed;
        items.show(open === from ? to : open - Number(open > from && open <= to) + Number(open < from && open >= to));
      });
      return <ListItem drag={drag} key={at} title={title} words={words} picture={pictureUrl(base, picture)}
        open={folds ? items.open === at : undefined} toggle={() => items.toggle(at)}
        name={'item ' + (at + 1) + ' of ' + label} first={at === 0} last={at === list.length - 1} full={full}
        move={by => move(at, by)} copy={() => copy(at)}
        remove={() => { change(list.filter((_, index) => index !== at)); items.removed(at); }}>
        {plain
          ? <input id={id + '-' + at} aria-label={title} maxLength={field.max} value={typeof item === 'string' ? item : ''} onChange={e => update(at, e.target.value)} />
          : entry(values, next => update(at, next))}
      </ListItem>;
    })}
    <div className={styles.adders}>
      <Button size="sm" variant="secondary" icon={<Plus size={15} aria-hidden="true" />} disabled={full}
        onClick={() => { change([...list, plain ? '' : {}]); items.show(list.length); }}>Add {one.toLowerCase()}</Button>
      {pictureKey && <Button size="sm" variant="secondary" icon={<Images size={15} aria-hidden="true" />} disabled={full} onClick={() => setLibrary(true)}>Add several {label.toLowerCase()}</Button>}
    </div>
    {full && <p className={styles.none}>This list is full ({limit}).</p>}
    {pictureKey && <Modal open={library} size="lg" title={'Add ' + label.toLowerCase()} onClose={() => setLibrary(false)}>
      <MediaGallery chooseMany={addPictures} room={limit - list.length} />
    </Modal>}
  </fieldset>;
}
