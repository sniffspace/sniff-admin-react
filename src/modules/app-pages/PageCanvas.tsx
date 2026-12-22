import { CardOrder, cardDrag } from './cardOrder';
import { createContext, memo, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { EyeOff, Lock } from 'lucide-react';
import type { AppPage, AppPageField, AppPageListField, AppPageSection } from './api';
import { cleanHtml } from './richHtml';
import { withoutIds, wordsOf } from './listOps';
import type { LocalBlock, LocalEntry } from './listOps';
import { BACKGROUNDS, drawnOn, entryName, isList, keyOf, problemsUnder, short } from './pageParts';
import type { Device, Problems, Selection, Values } from './pageParts';
import { findLayer } from '../builder/layers';
import { DESIGN_PATH, designOf } from './nativeDesign';
import { ContentBlock } from '../builder/ContentBlock';
import { WordingCanvas } from './WordingCanvas';

import styles from './PageBuilder.module.css';

/* Pages builder - the canvas: the page drawn the way the app lays it out, section by section, on a
   computer or a phone. Every part that can be changed is drawn; what the app does not draw on this
   screen (a picture's description, the words for the other screen, a form's messages) is listed under
   its section, so nothing is out of reach. With `onSelect` each part is a button that chooses it; with
   none the canvas only shows the page (the view page). */

export interface PageCanvasProps {
  page: AppPage;
  values: Values;
  device: Device;
  /** What the app shows now: a part that differs from it is marked as changed. Without it nothing is marked. */
  compare?: Values;
  problems?: Problems;
  selection?: Selection | null;
  selectedBlock?: string;
  onSelect?: (selection: Selection) => void;
  onBlock?: (id: string, childId?: string) => void;
  onBlockMenu?: (id: string, x: number, y: number) => void;
  onInsertBlock?: (id: string) => void;
  /** The address of a picture for the name held: a single picture is named with its field, a list's without. */
  pictureUrl: (name: unknown, field?: AppPageField) => string | null;
}

const NO_PROBLEMS: Problems = {};

/** Cleaned HTML, drawn. The server stores only cleaned HTML; it is cleaned again here, so nothing in it can run. */
const Rich = memo(function Rich({ html, className }: { html: string; className?: string }) {
  const clean = useMemo(() => cleanHtml(html), [html]);
  return <div className={`${styles.rich} ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: clean }} />;
});

const Attached = createContext<(path:string)=>ReactNode>(()=>null);

interface PartProps {
  path?: string;
  /** The part's name: its tag when chosen, and what its button is called. */
  label: string;
  selected?: boolean;
  changed?: boolean;
  problem?: boolean;
  onPick?: () => void;
  className?: string;
  children: ReactNode;
}

/** One part of the page that can be chosen: its content, under a button that covers it. */
function Part({ path, label, selected = false, changed = false, problem = false, onPick, className, children }: PartProps) {
  const box = useRef<HTMLDivElement>(null);
  // A part chosen in the layers is brought into view; one clicked here is in view already.
  useEffect(() => {
    if (selected) box.current?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);
  const classes = [styles.part, onPick ? styles.partPickable : '', selected ? styles.partSelected : '', changed ? styles.partChanged : '', problem ? styles.partProblem : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <div ref={box} className={classes} data-editor-layer={path}>
      {onPick ? <button type="button" className={styles.pick} aria-label={label} aria-pressed={selected} onClick={onPick} /> : null}
      {selected ? (
        <span className={styles.partTag} aria-hidden="true">
          {label}
        </span>
      ) : null}
      {changed ? <span className="visually-hidden">Changed: </span> : null}
      {children}
    </div>
  );
}

const TEXT_CLASS: Record<string, string | undefined> = {
  kicker: styles.kicker,
  title: styles.title,
  mobile_title: styles.title,
  final_title: styles.title,
  name: styles.title,
  role: styles.role,
  body_highlight: styles.highlight,
  button_label: styles.button,
  link_label: styles.link,
};

/** The words of a single part, or a note that it is empty (still there to be chosen). */
function Words({ field, value }: { field: AppPageField; value: string }) {
  const key = keyOf(field.path);
  if (!value.trim()) return <p className={styles.empty}>Empty: {field.label.toLowerCase()}</p>;
  if (field.format === 'html') return <Rich html={value} />;
  return <p className={TEXT_CLASS[key] ?? styles.text}>{value}</p>;
}

interface EntryProps {
  field: AppPageListField;
  section: string;
  index: number;
  selected: boolean;
  changed: boolean;
  problem: boolean;
  onSelect?: (selection: Selection) => void;
  pictureUrl: PageCanvasProps['pictureUrl'];
}

/** One block of a legal text. */
const CanvasBlock = memo(function CanvasBlock({ block, field, section, index, selected, changed, problem, onSelect }: EntryProps & { block: LocalBlock }) {
  const label = entryName(field, block, index, wordsOf);
  const List = block.type === 'ordered_list' ? 'ol' : 'ul';
  return (
    <Part label={label} selected={selected} changed={changed} problem={problem} onPick={onSelect ? () => onSelect({ kind: 'entry', section, path: field.path, id: block._id }) : undefined}>
      {block.type === 'heading' ? (
        block.text.trim() ? (
          <p className={styles.docHeading}>{block.text}</p>
        ) : (
          <p className={styles.empty}>Empty heading</p>
        )
      ) : block.type === 'paragraph' ? (
        block.html ? (
          <Rich html={block.html} />
        ) : (
          <p className={styles.empty}>Empty paragraph</p>
        )
      ) : block.items.length ? (
        <List className={styles.docList}>
          {block.items.map((item, at) => (
            <li key={at}>
              <Rich html={item.html} />
              {item.children.length ? (
                <ul>
                  {item.children.map((child, sub) => (
                    <li key={sub}>
                      <Rich html={child} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </List>
      ) : (
        <p className={styles.empty}>Empty list</p>
      )}
    </Part>
  );
});

/** One card, row, step or team member. */
const CanvasEntry = memo(function CanvasEntry({ entry, field, section, index, selected, changed, problem, onSelect, pictureUrl }: EntryProps & { entry: LocalEntry }) {
  const move = useContext(CardOrder);
  const attached = useContext(Attached);
  const path = field.path + '/' + index;
  const label = entryName(field, entry, index, wordsOf);
  const heading = field.keys?.find((spec) => spec.key === 'title' || spec.key === 'name') ?? field.keys?.find((spec) => spec.kind === 'text');
  const alt = typeof entry.image_alt === 'string' ? entry.image_alt : '';
  return (
    <div {...cardDrag(field.path,entry._id,onSelect && !field.locked && !field.fixed ? move : undefined)} data-editor-layer={path}>
    <Part label={label} className={styles.entry} selected={selected} changed={changed} problem={problem} onPick={onSelect ? () => onSelect({ kind: 'entry', section, path: field.path, id: entry._id }) : undefined}>
      {(field.keys ?? []).map((spec) => {
        const value = entry[spec.key];
        if (spec.kind === 'number')
          return (
            <span key={spec.key} className={styles.entryNumber}>
              {index + 1}
            </span>
          );
        if (spec.kind === 'picture') {
          const url = pictureUrl(value);
          return url ? <img key={spec.key} className={styles.entryPicture} src={url} alt={alt} loading="lazy" /> : null;
        }
        if (spec.kind === 'icon') return null;
        if (spec.kind === 'link')
          return value ? (
            <span key={spec.key} className={styles.chip}>
              <span className={styles.chipLabel}>{spec.label}</span> {String(value)}
            </span>
          ) : null;
        if (spec.kind === 'paragraphs') {
          const parts = Array.isArray(value) ? value : [];
          return parts.length ? <Rich key={spec.key} html={parts.join('')} /> : <p key={spec.key} className={styles.empty}>Empty: {spec.label.toLowerCase()}</p>;
        }
        const words = typeof value === 'string' ? value : '';
        if (spec.key === 'image_alt') return null;
        if (!words.trim()) return spec.required ? <p key={spec.key} className={styles.empty}>Empty: {spec.label.toLowerCase()}</p> : null;
        if (spec.format === 'html') return <Rich key={spec.key} html={words} />;
        return (
          <p key={spec.key} className={spec === heading ? styles.entryTitle : (TEXT_CLASS[spec.key] ?? styles.text)}>
            {words}
          </p>
        );
      })}
    </Part>
    {attached(path)}
    </div>
  );
});

/** The entries of a list with a problem, by place, from the problems' paths. */
function problemPlaces(problems: Problems, path: string): Set<number> {
  const places = new Set<number>();
  for (const key of problemsUnder(problems, path)) {
    const place = Number(key.slice(path.length + 1).split('/')[0]);
    if (key !== path && Number.isInteger(place)) places.add(place);
  }
  return places;
}

interface ListProps {
  field: AppPageListField;
  section: string;
  list: Values[string] | undefined;
  compare: Values[string] | undefined;
  problems: Problems;
  selection: Selection | null;
  onSelect?: (selection: Selection) => void;
  pictureUrl: PageCanvasProps['pictureUrl'];
}

/** A list of the page: cards in a grid, rows and steps one under another, a legal text as a document. */
function CanvasList({ field, section, list, compare, problems, selection, onSelect, pictureUrl }: ListProps) {
  // An entry is marked when the app shows no entry exactly like it: it was changed or added.
  const known = useMemo(() => (Array.isArray(compare) ? new Set(withoutIds(compare).map((entry) => JSON.stringify(entry))) : null), [compare]);
  if (!Array.isArray(list)) return null;
  const bad = problemPlaces(problems, field.path);
  const listProblem = Boolean(problems[field.path]);
  const chosen = selection?.kind === 'entry' && selection.path === field.path ? selection.id : null;
  if (field.of === 'text') {
    const picked = selection?.kind === 'field' && selection.path === field.path;
    const html = (list as string[]).join('');
    return (
      <Part
        label={field.label}
        selected={picked}
        changed={Array.isArray(compare) && JSON.stringify(compare) !== JSON.stringify(list)}
        problem={listProblem || bad.size > 0}
        onPick={onSelect ? () => onSelect({ kind: 'field', section, path: field.path }) : undefined}
      >
        {html ? <Rich html={html} /> : <p className={styles.empty}>Empty: {field.label.toLowerCase()}</p>}
      </Part>
    );
  }
  const marked = (entry: LocalEntry | LocalBlock) => {
    if (!known) return false;
    const { _id: _unused, ...content } = entry;
    return !known.has(JSON.stringify(content));
  };
  const shared = { field, section, onSelect, pictureUrl };
  if (field.of === 'block')
    return (
      <div className={`${styles.document} ${listProblem ? styles.listProblem : ''}`}>
        {(list as LocalBlock[]).map((block, index) => (
          <CanvasBlock key={block._id} {...shared} block={block} index={index} selected={chosen === block._id} changed={marked(block)} problem={bad.has(index)} />
        ))}
        {list.length ? null : <p className={styles.empty}>This text has no blocks.</p>}
      </div>
    );
  const stacked = field.keys?.some((spec) => spec.kind === 'paragraphs' || spec.kind === 'number') ?? false;
  return (
    <div className={`${stacked ? styles.rows : styles.cards} ${listProblem ? styles.listProblem : ''}`}>
      {(list as LocalEntry[]).map((entry, index) => (
        <CanvasEntry key={entry._id} {...shared} entry={entry} index={index} selected={chosen === entry._id} changed={marked(entry)} problem={bad.has(index)} />
      ))}
      {list.length ? null : <p className={styles.empty}>No {field.label.toLowerCase()} yet.</p>}
    </div>
  );
}

interface SectionProps {
  section: AppPageSection;
  values: Values;
  compare: Values | undefined;
  problems: Problems;
  device: Device;
  selection: Selection | null;
  onSelect?: (selection: Selection) => void;
  pictureUrl: PageCanvasProps['pictureUrl'];
}

/** A section's parts in page order, cut into runs: single parts drawn together, then each list. */
function runsOf(section: AppPageSection): (AppPageField[] | AppPageListField)[] {
  const runs: (AppPageField[] | AppPageListField)[] = [];
  for (const field of section.fields) {
    const last = runs[runs.length - 1];
    if (isList(field)) runs.push(field);
    else if (Array.isArray(last)) last.push(field);
    else runs.push([field]);
  }
  return runs;
}

/** Which selection, if any, is inside this section: what its drawing depends on. */
const within = (selection: Selection | null, id: string): Selection | null => (selection && selection.kind !== 'page' && selection.section === id ? selection : null);

/** A section is drawn again only when something of its own changed, so typing in one never redraws the rest. */
function sameSection(a: SectionProps, b: SectionProps): boolean {
  if (a.section !== b.section || a.device !== b.device || a.problems !== b.problems || a.onSelect !== b.onSelect || a.pictureUrl !== b.pictureUrl) return false;
  if (within(a.selection, a.section.id) !== within(b.selection, b.section.id)) return false;
  for (const path of [a.section.switch.path, ...a.section.fields.map((field) => field.path)]) {
    if (a.values[path] !== b.values[path] || a.compare?.[path] !== b.compare?.[path]) return false;
  }
  return true;
}

const CanvasSection = memo(function CanvasSection({ section, values, compare, problems, device, selection, onSelect, pictureUrl }: SectionProps) {
  const attached = useContext(Attached);
  const shown = values[section.switch.path] !== false;
  const picked = within(selection, section.id);
  const differs = (path: string) => compare !== undefined && compare[path] !== undefined && values[path] !== compare[path];
  const pick = (path: string) => (onSelect ? () => onSelect({ kind: 'field', section: section.id, path }) : undefined);
  const singles = section.fields.filter((field): field is AppPageField => !isList(field));
  const backgroundKey = BACKGROUNDS[device].find((key) => singles.some((field) => keyOf(field.path) === key && values[field.path]));
  const background = singles.find((field) => keyOf(field.path) === backgroundKey);
  const drawn = (field: AppPageField) => drawnOn(field, device, section.fields);
  const extras = singles.filter((field) => field !== background && !drawn(field));
  const state = (field: AppPageField) => ({
    path: field.path,
    label: field.label,
    selected: picked?.kind === 'field' && picked.path === field.path,
    changed: differs(field.path),
    problem: Boolean(problems[field.path]),
    onPick: pick(field.path),
  });
  const single = (field: AppPageField) => {
    const value = String(values[field.path] ?? '');
    if (field.kind === 'picture') {
      const url = pictureUrl(value, field);
      const alt = singles.find((other) => keyOf(other.path) === 'image_alt');
      return (
        <Part key={field.path} {...state(field)} className={styles.pictureBox}>
          {url ? <img className={styles.picture} src={url} alt={String((alt && values[alt.path]) ?? '')} loading="lazy" /> : <p className={styles.empty}>{value || 'No picture'}</p>}
        </Part>
      );
    }
    return (
      <div key={field.path} className={styles.wordSlot}>
        <Part {...state(field)}><Words field={field} value={value} /></Part>
        {attached(field.path)}
      </div>
    );
  };
  let bannerUsed = false;
  return (
    <section data-editor-layer={section.id} className={`${styles.section} ${shown ? '' : styles.sectionHidden} ${picked?.kind === 'section' ? styles.sectionSelected : ''}`} aria-label={section.label}>
      {onSelect ? (
        <button type="button" className={styles.pick} aria-label={`Section: ${section.label}`} aria-pressed={picked?.kind === 'section'} onClick={() => onSelect({ kind: 'section', section: section.id })} />
      ) : null}
      <p className={`${styles.sectionHead} ${differs(section.switch.path) ? styles.sectionHeadChanged : ''}`}>
        <span>{section.label}</span>
        {shown ? null : (
          <span className={styles.badge}>
            <EyeOff size={14} aria-hidden="true" /> Hidden in the app
          </span>
        )}
        {differs(section.switch.path) ? <span className={styles.badgeChanged}>{shown ? 'Will be shown' : 'Will be hidden'}</span> : null}
        {section.locked ? (
          <span className={styles.badge}>
            <Lock size={14} aria-hidden="true" /> Can’t be changed here
          </span>
        ) : null}
      </p>
      <div className={styles.sectionBody}>
        {runsOf(section).map((run) => {
          if (!Array.isArray(run))
            return (
              <CanvasList key={run.path} field={run} section={section.id} list={values[run.path]} compare={compare?.[run.path]} problems={problems} selection={picked} onSelect={onSelect} pictureUrl={pictureUrl} />
            );
          const inPlace = run.filter((field) => field !== background && drawn(field));
          const pictures = inPlace.filter((field) => field.kind === 'picture');
          const words = inPlace.filter((field) => field.kind !== 'picture');
          const first = run[0] as AppPageField;
          if (background && !bannerUsed) {
            bannerUsed = true;
            const url = pictureUrl(values[background.path], background);
            return (
              <div key={first.path} className={styles.banner}>
                <Part {...state(background)} className={styles.bannerPicture}>
                  {url ? <img src={url} alt="" loading="lazy" /> : null}
                </Part>
                <div className={styles.bannerWords}>{inPlace.map(single)}{attached(section.switch.path)}</div>
              </div>
            );
          }
          if (!inPlace.length) return null;
          return pictures.length && words.length ? (
            <div key={first.path} className={styles.media}>
              <div className={styles.flow}>{words.map(single)}</div>
              <div className={styles.flow}>{pictures.map(single)}</div>
            </div>
          ) : (
            <div key={first.path} className={styles.flow}>
              {inPlace.map(single)}
            </div>
          );
        })}
        {!bannerUsed && attached(section.switch.path)}
        {extras.length ? (
          <div className={styles.extras}>
            <p className={styles.extrasTitle}>More in this section</p>
            <ul className={styles.extrasList}>
              {extras.map((field) => {
                const value = String(values[field.path] ?? '');
                const url = field.kind === 'picture' ? pictureUrl(value, field) : null;
                return (
                  <li key={field.path}>
                    <Part {...state(field)} className={styles.extra}>
                      <span className={styles.chipLabel}>{field.label}</span>
                      {url ? <img className={styles.extraPicture} src={url} alt="" loading="lazy" /> : <span className={styles.extraValue}>{field.format === 'html' ? short(wordsOf(value), 90) : short(value, 90) || '(empty)'}</span>}
                    </Part>
                    {attached(field.path)}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        {section.fields.length ? null : <p className={styles.empty}>This section has nothing to change besides showing or hiding it.</p>}
      </div>
    </section>
  );
}, sameSection);

/**
 * The page drawn section by section, for a computer or a phone.
 *
 * @param {PageCanvasProps} props - The page, the values to draw, and (in the builder) the part chosen.
 * @returns {JSX.Element} The canvas.
 */
export function PageCanvas({ page, values, device, compare, problems = NO_PROBLEMS, selection: originalSelection = null, selectedBlock, onSelect, onBlock, onBlockMenu, onInsertBlock, pictureUrl }: PageCanvasProps) {
  if (page.wording_only) return <WordingCanvas page={page} values={values} problems={problems} compare={compare} device={device} onSelect={onSelect} />;
  const pageFields = page.page_fields ?? [];
  const pageChanged = compare !== undefined && pageFields.some((field) => values[field.path] !== compare[field.path]);
  const design = page.builder_layout ? designOf(page, values[DESIGN_PATH]) : null;
  const selection = selectedBlock && design && findLayer(design.blocks, selectedBlock) ? null : originalSelection;
  const originals = new Map(page.sections.map(section => [section.id, section]));
  const inserted = new Map(design?.blocks.map(block => [block.id, block]));
  const hosts = new Map(design?.blocks.flatMap(block => {
    const path = design.rowSlots?.[block.id];
    return path ? [[path,block] as const] : [];
  }));
  const attached = (path:string) => hosts.get(path)?.blocks?.map((block,index) =>
    <ContentBlock key={block.id} block={block} index={index} selected={selectedBlock} select={onBlock} menu={onBlockMenu}
      insert={onInsertBlock} base={page.picture_base} />);
  const order = design?.order ?? Array.from(originals.keys());
  const placed = new Set(Object.values(design?.slots ?? {}));
  const original = (id: string) => {
    const section = originals.get(id);
    return section && !design?.hidden.includes(id) ? <CanvasSection key={id} section={section} values={values} compare={compare}
      problems={problems} device={device} selection={selection} onSelect={onSelect} pictureUrl={pictureUrl} /> : null;
  };

  return (
    <div className={`${styles.canvas} ${styles[device]}`}>
      {pageFields.length || onSelect ? (
        <Part
          label="Page settings"
          className={styles.pageBar}
          selected={selection?.kind === 'page'}
          changed={pageChanged}
          problem={pageFields.some((field) => problems[field.path]) || Boolean(problems.note)}
          onPick={onSelect ? () => onSelect({ kind: 'page' }) : undefined}
        >
          <span className={styles.pageBarName}>{page.name}</span>
          {pageFields.map((field) => (
            <span key={field.path} className={styles.chip}>
              <span className={styles.chipLabel}>{field.label}</span> {String(values[field.path] ?? '') || '(empty)'}
            </span>
          ))}
        </Part>
      ) : null}
      <Attached.Provider value={attached}>
      {order.map((id, index) => {
        if (design?.hidden.includes(id) || placed.has(id)) return null;
        const block = inserted.get(id);
        return block ? <ContentBlock key={id} block={block} index={index} selected={selectedBlock} select={onBlock} menu={onBlockMenu} insert={onInsertBlock}
          slots={design?.slots} original={original} base={page.picture_base} /> : original(id);
      })}

      </Attached.Provider>
      {order.length || pageFields.length ? null : <p className={styles.empty}>This page has nothing the Page manager can change.</p>}
    </div>
  );
}
