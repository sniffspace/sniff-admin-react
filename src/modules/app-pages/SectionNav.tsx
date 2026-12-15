import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, EyeOff, Pencil, Plus, Settings2 } from 'lucide-react';
import type { AppPage, AppPageListField, AppPageSection } from './api';
import { wordsOf } from './listOps';
import type { LocalBlock, LocalEntry } from './listOps';
import { entryName, isList, problemsUnder } from './pageParts';
import type { Problems, Selection, Values } from './pageParts';
import styles from './PageBuilder.module.css';

/* Pages builder - the Layers panel: the page as a tree. Each section opens to its parts and to the
   entries of its lists; choosing one here chooses it on the canvas and opens it in Properties. The eye
   beside a section shows or hides it in the app. */

export interface LayersPanelProps {
  page: AppPage;
  values: Values;
  problems: Problems;
  selection: Selection | null;
  busy: boolean;
  onSelect: (selection: Selection) => void;
  /** Shows or hides a section. */
  onToggle: (path: string, shown: boolean) => void;
}

interface LayerEntryProps {
  onAdd?: (path:string)=>void;
  children?: React.ReactNode;
  field: AppPageListField;
  section: string;
  entry: LocalEntry | LocalBlock;
  index: number;
  selected: boolean;
  problem: boolean;
  onSelect: (selection: Selection) => void;
}

/** One entry of a list in the tree; drawn again only when it changes, so a long legal text stays quick. */
const LayerEntry = memo(function LayerEntry({ field, section, entry, index, selected, problem, onSelect, onAdd, children }: LayerEntryProps) {
  const name = useMemo(() => entryName(field, entry, index, wordsOf), [field, entry, index]);
  const row = useRef<HTMLButtonElement>(null);
  // An entry chosen on the canvas is brought into view here, even deep in a long legal text.
  useEffect(() => {
    if (selected) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  return (
    <li>
      <div className={styles.layerRow}>
      <button ref={row} data-entry-id={entry._id} data-entry-path={field.path} type="button" className={`${styles.layer} ${styles.layerDeep} ${problem ? styles.layerProblem : ''}`} aria-current={selected ? 'true' : undefined} onClick={() => onSelect({ kind: 'entry', section, path: field.path, id: entry._id })}>
        <span className={styles.layerText}>{name}</span>
        {problem ? <span className="visually-hidden"> (to fix)</span> : null}
      </button>
      {onAdd && <button type="button" className={styles.layerIcon} aria-label={'Add block inside '+name} title="Add block inside" onClick={()=>onAdd(field.path+'/'+index)}><Plus size={16} aria-hidden="true"/></button>}
      </div>
      {children}
    </li>
  );
});

interface LayerSectionProps {
  onRename?:()=>void;
  onAdd?:(path:string)=>void;
  renderRow?:(path:string)=>React.ReactNode;
  section: AppPageSection;
  values: Values;
  problems: Problems;
  selection: Selection | null;
  open: boolean;
  busy: boolean;
  onSelect: (selection: Selection) => void;
  onToggle: (path: string, shown: boolean) => void;
  onOpen: (id: string, open: boolean) => void;
}

const within = (selection: Selection | null, id: string): Selection | null => (selection && selection.kind !== 'page' && selection.section === id ? selection : null);

function sameLayer(a: LayerSectionProps, b: LayerSectionProps): boolean {
  if (a.onRename !== b.onRename || a.renderRow !== b.renderRow || a.onAdd !== b.onAdd || a.section !== b.section || a.open !== b.open || a.busy !== b.busy || a.problems !== b.problems || a.onSelect !== b.onSelect || a.onToggle !== b.onToggle || a.onOpen !== b.onOpen) return false;
  if (within(a.selection, a.section.id) !== within(b.selection, b.section.id)) return false;
  return [a.section.switch.path, ...a.section.fields.map((field) => field.path)].every((path) => a.values[path] === b.values[path]);
}

export const LayerSection = memo(function LayerSection({ section, onRename, onAdd, renderRow, values, problems, selection, open, busy, onSelect, onToggle, onOpen }: LayerSectionProps) {
  const picked = within(selection, section.id);
  const shown = values[section.switch.path] !== false;
  const toFix = section.fields.reduce((count, field) => count + problemsUnder(problems, field.path).length, 0);
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <li className={styles.layerSection}>
      <div className={`${styles.layerRow} ${shown ? '' : styles.layerOff}`}>
        <button type="button" className={styles.layerIcon} aria-expanded={open} aria-label={`Parts of ${section.label}`} disabled={!section.fields.length} onClick={() => onOpen(section.id, !open)}>
          <Chevron size={16} aria-hidden="true" />
        </button>
        <button type="button" className={styles.layer} aria-current={picked?.kind === 'section' ? 'true' : undefined} onClick={() => onSelect({ kind: 'section', section: section.id })}>
          <span className={styles.layerText} title={section.label}>{section.label}</span>
          {toFix ? (
            <span className={styles.layerCount}>
              {toFix}
              <span className="visually-hidden"> to fix</span>
            </span>
          ) : null}
        </button>
        {onRename && <button type="button" className={styles.layerIcon} aria-label={'Rename section '+section.label} title="Rename section" disabled={busy} onClick={onRename}><Pencil size={15} aria-hidden="true"/></button>}
        <button
          type="button"
          role="switch"
          className={styles.layerIcon}
          aria-checked={shown}
          aria-label={`Show ${section.label} in the app`}
          title={shown ? 'Shown in the app. Press to hide it.' : 'Hidden in the app. Press to show it.'}
          disabled={busy || section.locked}
          onClick={() => onToggle(section.switch.path, !shown)}
        >
          {shown ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
        </button>
      </div>
      {open && section.fields.length ? (
        <ul className={styles.layerList}>
          {section.fields.map((field) => {
            const list = values[field.path];
            if (isList(field) && field.of !== 'text' && Array.isArray(list)) {
              const bad = new Set(problemsUnder(problems, field.path).map((key) => Number(key.slice(field.path.length + 1).split('/')[0])));
              return (
                <li key={field.path}>
                  <p className={styles.layerGroup}>
                    {field.label} <span>{list.length}</span>
                  </p>
                  <ul className={styles.layerList}>
                    {(list as (LocalEntry | LocalBlock)[]).map((entry, index) => (
                      <LayerEntry key={entry._id} field={field} section={section.id} entry={entry} index={index} selected={picked?.kind === 'entry' && picked.id === entry._id} problem={bad.has(index)} onSelect={onSelect}
                        onAdd={!busy && !field.locked && !section.locked && field.of==='object' && !field.fixed && !field.path.endsWith('/ctas') ? onAdd : undefined}>
                        {renderRow?.(field.path+'/'+index)}
                      </LayerEntry>
                    ))}
                  </ul>
                </li>
              );
            }
            const problem = problemsUnder(problems, field.path).length > 0;
            return (
              <li key={field.path}>
                <button
                  type="button"
                  className={`${styles.layer} ${styles.layerDeep} ${problem ? styles.layerProblem : ''}`}
                  aria-current={picked?.kind === 'field' && picked.path === field.path ? 'true' : undefined}
                  onClick={() => onSelect({ kind: 'field', section: section.id, path: field.path })}
                >
                  <span className={styles.layerText}>{field.label}</span>
                  {problem ? <span className="visually-hidden"> (to fix)</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </li>
  );
}, sameLayer);

/**
 * The page as a tree of sections, their parts and their lists' entries.
 *
 * @param {LayersPanelProps} props - The page, its values and what choosing a part calls.
 * @returns {JSX.Element} The panel.
 */
export function LayersPanel({ page, values, problems, selection, busy, onSelect, onToggle }: LayersPanelProps) {
  const chosen = selection && selection.kind !== 'page' ? selection.section : null;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(chosen ? [chosen] : []));
  const [seen, setSeen] = useState(chosen);
  // The section of the part chosen opens, so the part can be seen in the tree; it can be closed again.
  if (chosen !== seen) {
    setSeen(chosen);
    if (chosen && !open.has(chosen)) setOpen(new Set([...open, chosen]));
  }
  const toggleOpen = useMemo(
    () => (id: string, next: boolean) =>
      setOpen((old) => {
        const out = new Set(old);
        if (next) out.add(id);
        else out.delete(id);
        return out;
      }),
    [],
  );
  const pageProblem = (page.page_fields ?? []).some((field) => problems[field.path]) || Boolean(problems.note);
  return (
    <nav className={styles.layers} aria-label="Layers">
      <h2 className={styles.panelTitle}>Layers</h2>
      <ul className={styles.layerList}>
        <li>
          <button type="button" className={`${styles.layer} ${pageProblem ? styles.layerProblem : ''}`} aria-current={selection?.kind === 'page' ? 'true' : undefined} onClick={() => onSelect({ kind: 'page' })}>
            <Settings2 size={16} aria-hidden="true" />
            <span className={styles.layerText}>Page settings</span>
            {pageProblem ? <span className="visually-hidden"> (to fix)</span> : null}
          </button>
        </li>
        {page.sections.map((section) => (
          <LayerSection key={section.id} section={section} values={values} problems={problems} selection={selection} open={open.has(section.id)} busy={busy} onSelect={onSelect} onToggle={onToggle} onOpen={toggleOpen} />
        ))}
      </ul>
    </nav>
  );
}
