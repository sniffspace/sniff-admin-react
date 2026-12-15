import { buttonFields } from './editorUrls';
import { CanvasSelectionContext } from './selection-focus';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Lock, Plus, RotateCcw, X } from 'lucide-react';
import { Button, inputClassName } from '@/components/ui';
import fieldStyles from '@/components/ui/Field.module.css';
import type { AppPage, AppPageField, AppPageListField, AppPageSection } from './api';
import { cleanHtml } from './richHtml';
import { EntryPanel, LINK_HINT, PictureControl, RichControl, TextControl } from './EntryEditor';
import type { EditorActions } from './EntryEditor';
import { blankBlock, blankEntry, htmlToParagraphs, insertAfter, withIds, wordsOf } from './listOps';
import type { LocalBlock, LocalEntry } from './listOps';
import {InspectorTabs} from '../builder/InspectorTabs';
import { layerName, type Design } from './nativeDesign';
import { entryName, isHtmlField, isList, listCurrent, manyOf, oneOf, short } from './pageParts';
import type { Problems, Selection, Value, Values } from './pageParts';
import shared from './AppPages.module.css';
import styles from './PageBuilder.module.css';

/* Pages builder - the Properties panel: the form for the part chosen. The page itself (its own words
   and the note for the draft), a section (show or hide it, and what it holds), one word, picture or link
   address, or one entry of a list. Every change shows on the canvas straight away. */

export interface PropertiesPanelProps {
  setFieldVisibility?:(path:string,shown:boolean)=>void;
  onBack?:()=>void;
  design?:Design;
  updateStyle?:(id:string,style:Record<string,unknown>)=>void;
  openBlock?:(id:string)=>void;
  page: AppPage;
  values: Values;
  problems: Problems;
  selection: Selection;
  note: string;
  actions: EditorActions;
  onNote: (note: string) => void;
  onChange: (path: string, value: Value) => void;
  onSelect: (selection: Selection) => void;
  /** Closes the panel where it is a sheet over the page (phones). */
  onClose: () => void;
}

const LOCKED = 'This can’t be changed here.';

function LockNote({ reason }: { reason?: string | null }) {
  return (
    <p className={shared.locked}>
      <Lock size={14} aria-hidden="true" />
      <span>{reason || LOCKED}</span>
    </p>
  );
}

/** What a draft said for a part the page file has since changed, with a button that takes it up again. */
function StaleNote({ what, children, onUse, busy }: { what: string; children: ReactNode; onUse: () => void; busy: boolean }) {
  return (
    <div className={shared.stale}>
      <p>The page file changed after the draft was saved, so the draft’s {what} no longer fit. This starts from the file’s. The draft said:</p>
      {children}
      <button type="button" className={shared.smallButton} disabled={busy} onClick={onUse}>
        Use the draft’s {what}
      </button>
    </div>
  );
}

interface FieldPanelProps {
  field: AppPageField;
  value: string;
  problem?: string;
  locked: boolean;
  actions: EditorActions;
  onChange: (path: string, value: Value) => void;
}

/** The form for one word, picture or link address. */
export function FieldPanel({ field, value, problem, locked, actions, onChange }: FieldPanelProps) {
  const set = (next: string) => onChange(field.path, next);
  // The formatted editor keeps its own copy while typing; it starts again when words are put in from outside it.
  const [restarts, setRestarts] = useState(0);
  const put = (next: string) => {
    set(next);
    setRestarts((count) => count + 1);
  };
  const optional = field.required ? undefined : 'Optional.';
  const stale =
    field.stale_draft !== undefined && !locked ? (
      <StaleNote what={field.kind === 'picture' ? 'picture' : 'words'} busy={actions.busy} onUse={() => put(String(field.stale_draft))}>
        {isHtmlField(field) ? <div className={shared.rich} dangerouslySetInnerHTML={{ __html: cleanHtml(String(field.stale_draft)) }} /> : <p>{String(field.stale_draft)}</p>}
      </StaleNote>
    ) : null;
  const putBack =
    !locked && field.kind !== 'picture' && value !== field.current ? (
      <button type="button" className={shared.smallButton} disabled={actions.busy} onClick={() => put(field.current)}>
        <RotateCcw size={14} aria-hidden="true" /> Put back what the app shows now
      </button>
    ) : null;
  if (field.kind === 'picture')
    return (
      <>
        <PictureControl
          label={field.label}
          name={value}
          originalName={String(field.value)}
          url={actions.pictureUrl(value, field)}
          error={problem}
          lockReason={field.lock_reason}
          actions={actions}
          onFile={locked ? undefined : (file) => actions.onPicture(field.path, field.path, file, set)}
          onRemove={!locked && value?()=>set(''):undefined}
          onReset={!locked && value !== field.current ? () => set(field.current) : undefined}
        />
        {stale}
      </>
    );
  if (locked)
    return (
      <>
        <p className={fieldStyles.label}>{field.label}</p>
        {isHtmlField(field) ? <div className={`${shared.rich} text-muted`} dangerouslySetInnerHTML={{ __html: cleanHtml(value) }} /> : <p className="text-muted">{value || '(empty)'}</p>}
        <LockNote reason={field.lock_reason} />
      </>
    );
  return (
    <>
      {field.kind === 'link' ? (
        <TextControl label={field.label} value={value} max={field.max ?? 500} error={problem} hint={field.path.endsWith('/button_url') ? 'Leave blank for the original action. Use /about-us, https:// or a section such as #yard_section.' : field.path.endsWith('/route') ? 'Use /about-us, https:// or #section.' : LINK_HINT} placeholder="/about-us" disabled={actions.busy} onChange={set} />
      ) : isHtmlField(field) ? (
        <RichControl key={restarts} label={field.label} value={value} error={problem} hint={optional} disabled={actions.busy} onChange={set} />
      ) : (
        <TextControl label={field.label} value={value} max={field.max} multiline={field.multiline} error={problem} hint={optional} disabled={actions.busy} onChange={set} />
      )}
      {putBack}
      {stale}
    </>
  );
}

interface SectionPanelProps {
  section: AppPageSection;
  values: Values;
  problems: Problems;
  actions: EditorActions;
  onChange: (path: string, value: Value) => void;
  onSelect: (selection: Selection) => void;
}

/** The form for a section: show or hide it, and what it holds. */
function SectionPanel({ section, values, problems, actions, onChange, onSelect }: SectionPanelProps) {
  const shown = values[section.switch.path] !== false;
  const off = actions.busy || section.locked;
  return (
    <>
      {section.description ? <p className={styles.intro}>{section.description}</p> : null}
      <label className={styles.switchRow}>
        <input type="checkbox" role="switch" checked={shown} disabled={off} onChange={(event) => onChange(section.switch.path, event.target.checked)} />
        <span>Show this section in the app</span>
      </label>
      {section.locked ? <LockNote reason="This section can’t be changed here." /> : null}
      {section.fields.length ? (
        <ul className={styles.partsList}>
          {section.fields.map((field) => {
            const value = values[field.path];
            if (!isList(field) || field.of === 'text') {
              const said = Array.isArray(value) ? wordsOf((value as string[]).join(' ')) : !isList(field) && isHtmlField(field) ? wordsOf(String(value ?? '')) : String(value ?? '');
              return (
                <li key={field.path}>
                  <button type="button" className={styles.partButton} onClick={() => onSelect({ kind: 'field', section: section.id, path: field.path })}>
                    <span>{field.label}</span>
                    <span>{short(said, 80) || '(empty)'}</span>
                  </button>
                  {problems[field.path] ? (
                    <p className={fieldStyles.error} role="alert">
                      {problems[field.path]}
                    </p>
                  ) : null}
                </li>
              );
            }
            const list = (Array.isArray(value) ? value : []) as (LocalEntry | LocalBlock)[];
            const canAdd = !section.locked && !field.locked && !field.fixed && (field.max === null || list.length < field.max);
            const source = (list.at(-1) ?? field.value[0]) as LocalEntry | undefined;
            const add = () => {
              const made = field.of === 'block' ? blankBlock('paragraph') : source ? blankEntry(field, source) : null;
              if (!made) return;
              onChange(field.path, insertAfter(list, null, made) as Value);
              onSelect({ kind: 'entry', section: section.id, path: field.path, id: made._id });
            };
            const first = list[0];
            const showCards = field.of === 'object' && !field.fixed;
            return (
              <li key={field.path}>
                <div className={styles.listHead}>
                  <p>
                    {field.label} ({list.length})
                  </p>
                  {canAdd && (field.of === 'block' || source) ? (
                    <Button size="sm" icon={<Plus size={16} aria-hidden="true" />} disabled={actions.busy} onClick={add}>
                      Add a {field.of === 'block' ? 'paragraph' : oneOf(field)}
                    </Button>
                  ) : null}
                </div>
                {showCards && list.length > 0 ? (
                  <div className={styles.cardPicker}>
                    {list.map((entry, index) => (
                      <button key={entry._id} type="button" className={styles.partButton} onClick={() => onSelect({ kind: 'entry', section: section.id, path: field.path, id: entry._id })}>
                        <span>{index + 1}. {entryName(field, entry, index, wordsOf)}</span>
                        <span>Edit {oneOf(field)}</span>
                      </button>
                    ))}
                  </div>
                ) : first ? (
                  <button type="button" className={styles.partButton} onClick={() => onSelect({ kind: 'entry', section: section.id, path: field.path, id: first._id })}>
                    <span>Open the {manyOf(field)}</span>
                    <span>{entryName(field, first, 0, wordsOf)}</span>
                  </button>
                ) : null}
                {!list.length && !section.locked && !field.locked ? (
                  <button type="button" className={shared.smallButton} disabled={actions.busy} onClick={() => onChange(field.path, withIds(field, listCurrent(field)))}>
                    <RotateCcw size={14} aria-hidden="true" /> Put back what the app shows now
                  </button>
                ) : null}
                {problems[field.path] ? (
                  <p className={fieldStyles.error} role="alert">
                    {problems[field.path]}
                  </p>
                ) : null}
                {field.locked ? <LockNote reason={field.lock_reason} /> : null}
                {field.stale_draft && !field.locked && !section.locked ? (
                  <StaleNote what={manyOf(field)} busy={actions.busy} onUse={() => onChange(field.path, withIds(field, field.stale_draft ?? []))}>
                    <p>
                      {field.stale_draft.length} {field.stale_draft.length === 1 ? oneOf(field) : manyOf(field)}
                    </p>
                  </StaleNote>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.intro}>This section has nothing to change besides showing or hiding it.</p>
      )}
    </>
  );
}

/** The form for the page itself: its own words, and the note kept with the draft. */
function PagePanel({ page, values, problems, note, actions, onNote, onChange }: Pick<PropertiesPanelProps, 'page' | 'values' | 'problems' | 'note' | 'actions' | 'onNote' | 'onChange'>) {
  const noteId = useId();
  return (
    <>
      <p className={styles.intro}>Save a draft to keep your changes. Publish when you’re ready to share them.</p>
      {(page.page_fields ?? []).filter(field => !field.path.startsWith('page/managed_content/text/seo_')).map((field) => (
        <FieldPanel key={field.path} field={field} value={String(values[field.path] ?? '')} problem={problems[field.path]} locked={field.locked} actions={actions} onChange={onChange} />
      ))}
      <div className={fieldStyles.field}>
        <label htmlFor={noteId} className={fieldStyles.label}>
          Note for this draft
        </label>
        <input
          id={noteId}
          type="text"
          className={inputClassName}
          maxLength={255}
          value={note}
          placeholder="For example: new opening hours for the holidays"
          aria-invalid={Boolean(problems.note)}
          aria-describedby={problems.note ? `${noteId}-error` : `${noteId}-hint`}
          disabled={actions.busy}
          onChange={(event) => onNote(event.target.value)}
        />
        <p id={`${noteId}-hint`} className={fieldStyles.hint}>
          Optional. Says what changed and why; it is kept with the version.
        </p>
        {problems.note ? (
          <p id={`${noteId}-error`} className={fieldStyles.error} role="alert">
            {problems.note}
          </p>
        ) : null}
      </div>
      {page.placeholders.length ? <p className={shared.hint}>Words in double braces are filled in by the app, so keep them exactly as shown: {page.placeholders.join(', ')}.</p> : null}
    </>
  );
}

/**
 * The Properties panel: the form for the part of the page chosen.
 *
 * @param {PropertiesPanelProps} props - The page, its values, the part chosen and what changing it calls.
 * @returns {JSX.Element} The panel.
 */
export function PropertiesPanel({ page, values, problems, selection, note, actions, onNote, onChange, onSelect, onClose, onBack, design,updateStyle,openBlock,setFieldVisibility }: PropertiesPanelProps) {
  const body = useRef<HTMLDivElement>(null);
  const fromCanvas = useContext(CanvasSelectionContext);
  const chosen = selection.kind === 'entry' ? `${selection.path}#${selection.id}` : selection.kind === 'field' ? selection.path : selection.kind === 'section' ? `section:${selection.section}` : 'page';
  const last = useRef(chosen);
  // Choosing a part puts the cursor in its first box, so it can be typed in straight away. Not when the
  // page opens: nothing was chosen then.
  useEffect(() => {
    if (last.current === chosen) return undefined;
    last.current = chosen;
    if (fromCanvas) return undefined;
    const frame = requestAnimationFrame(() => {
      // A part opened because it has a problem starts in the box to fix.
      const box = body.current;
      (box?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? box?.querySelector<HTMLElement>('input:not([type="file"]):not([type="checkbox"]):not(:disabled), textarea:not(:disabled), [contenteditable="true"]'))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [chosen, fromCanvas]);

  const section = selection.kind === 'page' ? undefined : page.sections.find((item) => item.id === selection.section);
  const field = section && (selection.kind === 'field' || selection.kind === 'entry') ? section.fields.find((item) => item.path === selection.path) : undefined;
  let title = 'Page settings';
  let where = page.name;
  let form: ReactNode = <PagePanel page={page} values={values} problems={problems} note={note} actions={actions} onNote={onNote} onChange={onChange} />;
  const pageField = selection.kind === 'field' && !selection.section ? page.page_fields?.find(item => item.path === selection.path) : undefined;
  if (pageField) {
    title = pageField.label;
    form = <FieldPanel field={pageField} value={String(values[pageField.path] ?? '')} problem={problems[pageField.path]} locked={pageField.locked} actions={actions} onChange={onChange} />;
  }
  if (section) {
    title = section.label;
    where = 'Section';
    form = <SectionPanel section={section} values={values} problems={problems} actions={actions} onChange={onChange} onSelect={onSelect} />;
    const list = field ? values[field.path] : undefined;
    if (field && !isList(field)) {
      title = field.label;
      where = section.label;
      const related = buttonFields(section, field);
      if (related.length > 1) title = 'Button and link';
      form = related.map(item => <FieldPanel key={item.path} field={item} value={String(values[item.path] ?? '')} problem={problems[item.path]} locked={section.locked || item.locked} actions={actions} onChange={onChange} />);
    } else if (field && field.of === 'text' && Array.isArray(list)) {
      title = field.label;
      where = section.label;
      form =
        section.locked || field.locked ? (
          <LockNote reason={field.lock_reason} />
        ) : (
          <RichControl
            key={field.path}
            label={field.label}
            mode="paragraphs"
            value={(list as string[]).join('')}
            error={problems[field.path]}
            hint="Press Enter for the next paragraph."
            disabled={actions.busy}
            onChange={(html) => onChange(field.path, htmlToParagraphs(html))}
          />
        );
    } else if (field && selection.kind === 'entry' && Array.isArray(list)) {
      const entries = list as (LocalEntry | LocalBlock)[];
      const index = entries.findIndex((entry) => entry._id === selection.id);
      const entry = entries[index];
      if (entry) {
        const listField: AppPageListField = section.locked ? { ...field, locked: true, lock_reason: 'This section can’t be changed here.' } : field;
        title = entryName(field, entry, index, wordsOf);
        where = `${section.label} · ${field.label}, ${index + 1} of ${entries.length}`;
        form = (
          <EntryPanel
            field={selection.property && !listField.keys?.some(key => key.kind === 'link') && !['checklist','interest_cards'].includes(section.type) && listField.keys?.some(key=>key.key===selection.property) ? {...listField,keys:listField.keys.filter(key=>key.key===selection.property)} : listField}
            list={entries}
            entry={entry}
            index={index}
            problems={problems}
            actions={actions}
            onList={(next) => onChange(field.path, next as Value)}
            onPick={(id) => onSelect(id ? { kind: 'entry', section: section.id, path: field.path, id } : { kind: 'section', section: section.id })}
          />
        );
      }
    }
  }
  let visibilityPath = selection.kind === 'field' ? selection.path : '';
  if(selection.kind==='entry'){
    const rows=values[selection.path];
    const index=Array.isArray(rows)?rows.findIndex(row=>typeof row!=='string' && row._id===selection.id):-1;
    if(index>=0) visibilityPath=selection.path+'/'+index+(selection.property?'/'+selection.property:'');
  }
  return (
    <aside className={styles.properties} aria-label="Properties">
      {onBack && <Button size="sm" variant="ghost" onClick={onBack}>← Back to Layers</Button>}
      <div className={styles.propsHead}>
        <div>
          <h2 className={styles.propsTitle}>{title}</h2>
          <p className={styles.propsWhere}>{where}</p>
        </div>
        <Button size="sm" className={styles.sheetClose} icon={<X size={16} aria-hidden="true" />} onClick={onClose}>
          Close
        </Button>
      </div>
      <div ref={body} className={styles.propsBody}>
        {design && setFieldVisibility && visibilityPath && <label className={styles.switchRow}><input role="switch" type="checkbox" checked={!design.hiddenFields?.includes(visibilityPath)} onChange={e=>setFieldVisibility(visibilityPath,e.target.checked)}/> Show on page</label>}
        {design && (selection.kind === 'page' || selection.kind === 'section') && <label className={styles.settingTarget}>Edit settings for<select value={selection.kind==='page'?'page':selection.section} onChange={e=>{const id=e.target.value;if(id==='page')onSelect({kind:'page'});else if(page.sections.some(s=>s.id===id))onSelect({kind:'section',section:id});else openBlock?.(id);}}><option value="page">Page settings</option>{design.order.filter(id=>!design.hidden.includes(id)).map(id=>{const native=page.sections.find(s=>s.id===id);const custom=design.blocks.find(n=>n.id===id);return <option key={id} value={id}>{design.names[id]||native?.label||(custom?layerName(custom):id)}</option>;})}</select></label>}
        {design&&section&&updateStyle&&selection.kind==='section'?<InspectorTabs key={section.id} layer={{id:section.id,type:'section',v:1,style:design.styles[section.id]}} advanced={false} change={layer=>updateStyle(section.id,layer.style??{})}>{form}</InspectorTabs>:form}
      </div>
    </aside>
  );
}
