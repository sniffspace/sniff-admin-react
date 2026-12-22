import { useState, type ReactNode } from 'react';
import type { cardDrag } from '../app-pages/cardOrder';
import { GripVertical, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronRight, CopyPlus, PencilLine, ImageOff, Trash2 } from 'lucide-react';
import styles from './BlockFields.module.css';

interface ToolsProps {
  /** What the buttons act on, in the words a screen reader says after "Move", "Duplicate" and "Remove". */
  name: string;
  first: boolean;
  last: boolean;
  move: (by: -1 | 1) => void;
  remove?: () => void;
  copy?: () => void;
  /** The list holds as many as it may, so a copy would not fit. */
  full?: boolean;
  /** Columns move left and right; everything else moves up and down. */
  sideways?: boolean;
}

/**
 * The buttons that move, copy and remove one entry of a list. Every list in both editors uses these.
 *
 * @param props - The entry, where it stands in its list, and what each button does.
 * @returns The buttons. One without its action is left out, or switched off when the entry cannot go.
 */
export function ItemTools({ name, first, last, move, copy, remove, full, sideways }: ToolsProps) {
  const [Back, On] = sideways ? [ArrowLeft, ArrowRight] : [ArrowUp, ArrowDown];
  const [back, on] = sideways ? ['left', 'right'] : ['up', 'down'];
  return <span className={styles.itemTools}>
    <button type="button" aria-label={`Move ${name} ${back}`} title={`Move ${back}`} disabled={first} onClick={() => move(-1)}><Back size={16} aria-hidden="true" /></button>
    <button type="button" aria-label={`Move ${name} ${on}`} title={`Move ${on}`} disabled={last} onClick={() => move(1)}><On size={16} aria-hidden="true" /></button>
    {copy && <button type="button" aria-label={`Duplicate ${name}`} title="Duplicate" disabled={full} onClick={copy}><CopyPlus size={16} aria-hidden="true" /></button>}
    <button type="button" data-danger="true" aria-label={`Remove ${name}`} title="Remove" disabled={!remove} onClick={remove}><Trash2 size={16} aria-hidden="true" /></button>
  </span>;
}

interface ItemProps extends ToolsProps {
  drag?: ReturnType<typeof cardDrag>;
  /** The entry's place in its list, such as "Question 2". */
  title: string;
  /** The entry's own first words, which it is known by while it is folded. */
  words?: string;
  /** The address of the entry's picture, shown small beside its words. */
  picture?: string;
  /** Whether the fields are in view. Left out for an entry that never folds. */
  open?: boolean;
  toggle?: () => void;
  children: ReactNode;
}

/**
 * One entry of a list: its heading with its buttons, and its fields under them.
 *
 * @param props - The heading, the buttons' settings, whether it folds, and the fields.
 * @returns The entry as a named group.
 */
export function ListItem({ drag, title, words, picture, open, toggle, copy, children, ...tools }: ItemProps) {
  const folds = open !== undefined;
  const [broken, setBroken] = useState('');
  return <div className={styles.item} role="group" aria-label={title} data-open={open || undefined}>
    <div {...drag} className={styles.itemHead}>
      {drag?.draggable && <GripVertical size={15} aria-hidden="true" />}
      {folds
        ? <button type="button" className={styles.itemName} aria-expanded={open} title={open ? 'Collapse ' + tools.name : 'Edit ' + tools.name} onClick={toggle}>
          <ChevronRight size={16} aria-hidden="true" />
          {picture && (broken === picture ? <i><ImageOff size={16} aria-hidden="true" /></i> : <img src={picture} alt="" onError={() => setBroken(picture)} />)}
          <span>{words || title}</span>
          {!open && <PencilLine size={15} aria-hidden="true" />}
        </button>
        : <span>{title}</span>}
      {/* A folded entry is known by its own words, so they get the room of the button that is used least. */}
      <ItemTools {...tools} copy={open === false ? undefined : copy} />
    </div>
    {open !== false && (folds ? <div className={styles.itemBody}>{children}</div> : children)}
  </div>;
}
