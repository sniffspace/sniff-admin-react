import { focusLayer, navigateLayers } from '../builder/layerKeys';
import { cardDrag, CardOrder } from './cardOrder';
import { memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, GripVertical, Eye, EyeOff, Image, Link2, Pilcrow, Plus, Settings2, Type, type LucideIcon } from 'lucide-react';
import type { AppPage, AppPageAnyField, AppPageListField, AppPageSection } from './api';
import { wordsOf } from './listOps';
import type { LocalBlock, LocalEntry } from './listOps';
import { entryName, isList, problemsUnder } from './pageParts';
import type { Problems, Selection, Values } from './pageParts';
import { blockIcon } from '../builder/blockIcons';
import rows from '../builder/Layers.module.css';
import studio from '../builder/Studio.module.css';

/* Pages builder - the Layers panel: the page as a tree. Each section opens to its parts and to the
   entries of its lists; choosing one here chooses it on the canvas and opens its form. The eye beside a
   section shows or hides it in the app. The rows are the block editor's own (Layers.module.css). */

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

const SectionIcon = blockIcon('section');
const ListIcon = blockIcon('list');

/** The picture that tells one part of a section from another at a glance. */
function partIcon(field: AppPageAnyField): LucideIcon {
  if (isList(field)) return ListIcon;
  if (field.kind === 'picture') return Image;
  if (field.kind === 'link') return Link2;
  return field.format === 'html' ? Pilcrow : Type;
}

interface LayerEntryProps {
  movable: boolean;
  onAdd?: (path: string) => void;
  children?: ReactNode;
  field: AppPageListField;
  section: string;
  entry: LocalEntry | LocalBlock;
  index: number;
  selected: boolean;
  problem: boolean;
  onSelect: (selection: Selection) => void;
}

/** One entry of a list in the tree; drawn again only when it changes, so a long legal text stays quick. */
const LayerEntry = memo(function LayerEntry({ movable, field, section, entry, index, selected, problem, onSelect, onAdd, children }: LayerEntryProps) {
  const move = useContext(CardOrder);
  const name = useMemo(() => entryName(field, entry, index, wordsOf), [field, entry, index]);
  const row = useRef<HTMLButtonElement>(null);
  // An entry chosen on the canvas is brought into view here, even deep in a long legal text.
  useEffect(() => {
    if (selected) row.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  return (
    <li>
      <div {...cardDrag(field.path,entry._id,movable ? move : undefined)} className={rows.row} data-on={selected} data-problem={problem}>
        {movable && move && <span aria-hidden="true" className={rows.grip} title="Drag to move"><GripVertical size={15} /></span>}
        <button ref={row} aria-keyshortcuts={movable && move ? 'Alt+ArrowUp Alt+ArrowDown' : undefined} data-entry-id={entry._id} data-entry-path={field.path} type="button" className={rows.name} title={name} aria-current={selected ? 'true' : undefined}
          onClick={() => onSelect({ kind: 'entry', section, path: field.path, id: entry._id })}>
          <span className={rows.words}><span>{name}</span></span>
          {problem ? <span className="visually-hidden"> (to fix)</span> : null}
        </button>
        {onAdd && <button type="button" className={rows.act} aria-label={'Add block inside ' + name} title="Add block inside" onClick={() => onAdd(field.path + '/' + index)}>
          <Plus size={16} aria-hidden="true" />
        </button>}
      </div>
      {children}
    </li>
  );
});

interface LayerSectionProps {
  focus?:(id:string)=>void;
  onAdd?: (path: string) => void;
  renderRow?: (path: string) => ReactNode;
  /** What else can be done with the section, at the end of its row. */
  tools?: ReactNode;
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
  if (a.focus !== b.focus || a.tools !== b.tools || a.renderRow !== b.renderRow || a.onAdd !== b.onAdd || a.section !== b.section || a.open !== b.open || a.busy !== b.busy || a.problems !== b.problems || a.onSelect !== b.onSelect || a.onToggle !== b.onToggle || a.onOpen !== b.onOpen) return false;
  if (within(a.selection, a.section.id) !== within(b.selection, b.section.id)) return false;
  return [a.section.switch.path, ...a.section.fields.map((field) => field.path)].every((path) => a.values[path] === b.values[path]);
}

/**
 * A section's row and, while it is open, the parts under it. The list item around them belongs to the caller.
 *
 * @param props - The section, its values and what choosing, hiding and opening it call.
 * @returns The row and its parts.
 */
export const LayerSection = memo(function LayerSection({ section, focus, tools, onAdd, renderRow, values, problems, selection, open, busy, onSelect, onToggle, onOpen }: LayerSectionProps) {
  const picked = within(selection, section.id);
  const shown = values[section.switch.path] !== false;
  const toFix = section.fields.reduce((count, field) => count + problemsUnder(problems, field.path).length, 0);
  const onRow = picked?.kind === 'section';
  const added = open && section.switch?.path ? renderRow?.(section.switch.path) : null;
  return (
    <>
      <div className={rows.row} data-on={onRow} data-off={!shown}>
        <button type="button" className={rows.caret} aria-expanded={open} aria-label={`Parts of ${section.label}`} disabled={!section.fields.length && !renderRow} onClick={() => onOpen(section.id, !open)}>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
        <button type="button" className={rows.name} data-layer-name="" onKeyDown={event=>focus && navigateLayers(event,focus)} onKeyUp={event=>focus && focusLayer(event,focus)} title={section.label} aria-current={onRow ? 'true' : undefined} onClick={() => onSelect({ kind: 'section', section: section.id })}>
          <SectionIcon size={16} aria-hidden="true" />
          <span className={rows.words}><span>{section.label}</span></span>
          {toFix ? (
            <span className={rows.count}>
              {toFix}
              <span className="visually-hidden"> to fix</span>
            </span>
          ) : null}
        </button>
        <button
          type="button"
          role="switch"
          className={rows.act}
          data-keep={!shown}
          aria-checked={shown}
          aria-label={`Show ${section.label} in the app`}
          title={shown ? 'Shown in the app. Press to hide it.' : 'Hidden in the app. Press to show it.'}
          disabled={busy || section.locked}
          onClick={() => onToggle(section.switch.path, !shown)}
        >
          {shown ? <Eye size={16} aria-hidden="true" /> : <EyeOff size={16} aria-hidden="true" />}
        </button>
        {tools}
      </div>
      {open && (section.fields.length || added) ? (
        <ul className={rows.list}>
          {section.fields.map((field) => {
            const list = values[field.path];
            if (isList(field) && field.of !== 'text' && Array.isArray(list)) {
              const bad = new Set(problemsUnder(problems, field.path).map((key) => Number(key.slice(field.path.length + 1).split('/')[0])));
              return (
                <li key={field.path}>
                  <p className={rows.group}>
                    {field.label} <span>{list.length}</span>
                  </p>
                  <ul className={rows.list}>
                    {(list as (LocalEntry | LocalBlock)[]).map((entry, index) => (
                      <LayerEntry movable={!busy && !field.locked && !section.locked && !field.fixed && list.length > 1} key={entry._id} field={field} section={section.id} entry={entry} index={index} selected={picked?.kind === 'entry' && picked.id === entry._id} problem={bad.has(index)} onSelect={onSelect}
                        onAdd={!busy && !field.locked && !section.locked && field.of === 'object' && !field.fixed && !field.path.endsWith('/ctas') ? onAdd : undefined}>
                        {renderRow?.(field.path + '/' + index)}
                      </LayerEntry>
                    ))}
                  </ul>
                </li>
              );
            }
            const problem = problemsUnder(problems, field.path).length > 0;
            const chosen = picked?.kind === 'field' && picked.path === field.path;
            const Icon = partIcon(field);
            return (
              <li key={field.path}>
                <div className={rows.row} data-on={chosen} data-problem={problem}>
                  <button type="button" className={rows.name} title={field.label} data-field-path={field.path} aria-current={chosen ? 'true' : undefined}
                    onClick={() => onSelect({ kind: 'field', section: section.id, path: field.path })}>
                    <Icon size={15} aria-hidden="true" />
                    <span className={rows.words}><span>{field.label}</span></span>
                    {problem ? <span className="visually-hidden"> (to fix)</span> : null}
                  </button>
                </div>
                {renderRow?.(field.path)}
              </li>
            );
          })}
          {added ? <li>{added}</li> : null}
        </ul>
      ) : null}
    </>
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
    <nav className={studio.sideBody} aria-label="Layers">
      <ul className={rows.list}>
        <li>
          <PageSettingsRow chosen={selection?.kind === 'page'} problem={pageProblem} open={() => onSelect({ kind: 'page' })} />
        </li>
        {page.sections.map((section) => (
          <li key={section.id}>
            <LayerSection section={section} values={values} problems={problems} selection={selection} open={open.has(section.id)} busy={busy} onSelect={onSelect} onToggle={onToggle} onOpen={toggleOpen} />
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The row that opens what belongs to the whole page: its name, its search words and its pictures.
 *
 * @param props - Whether it is open, whether something there needs fixing, and what opening it calls.
 * @returns One row, drawn like a section's.
 */
export function PageSettingsRow({ chosen = false, problem = false, open }: { chosen?: boolean; problem?: boolean; open: () => void }) {
  return <div className={rows.row} data-on={chosen} data-problem={problem}>
    <span className={rows.noCaret} />
    <button type="button" className={rows.name} aria-haspopup="dialog" aria-current={chosen ? 'true' : undefined} onClick={open}>
      <Settings2 size={16} aria-hidden="true" />
      <span className={rows.words}><span>Page settings</span></span>
      {problem ? <span className="visually-hidden"> (to fix)</span> : null}
    </button>
  </div>;
}
