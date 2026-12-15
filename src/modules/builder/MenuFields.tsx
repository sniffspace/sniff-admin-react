import { useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronRight, EyeOff, Globe2, Link2, ListTree, Megaphone, Plus, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import type { MenuAudience, MenuGroup, MenuLink, SiteNotice, SiteSocial } from './layers';
import styles from './SharedPart.module.css';

const socialNames = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' } as const;
const audiences = { everyone: 'Everyone', signed_in: 'Signed-in members', signed_out: 'Signed-out visitors' };
const textError = /[<>]|\p{Cc}/u;
const siteSetting = /^\{\{(?:SUPPORT_URL|FAQ_URL|BLOG_BASE_URL|FRONTEND_BASE_URL)\}\}(?:\/[\w/?#=&.%-]*)?$/;

/**
 * Mirrors the visitor link formats accepted by the shared-part validator.
 * @param value - The path, site setting or address entered by an editor.
 * @returns Whether the visitor app can safely open the destination.
 */
function validTarget(value: string) {
  if (!value || textError.test(value) || /[\\\s]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  if (siteSetting.test(value)) return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Changes a single list of siblings, retaining all ancestor links and imported page references.
 * @param links - The current set of links.
 * @param parent - Indices leading to the parent of the changed list.
 * @param transform - The insertion, replacement, move or removal to apply.
 * @returns The next immutable tree.
 */
function changeLinks(links: MenuLink[], parent: number[], transform: (items: MenuLink[]) => MenuLink[]): MenuLink[] {
  if (!parent.length) return transform(links);
  return links.map((link, i) => i === parent[0]
    ? { ...link, children: changeLinks(link.children ?? [], parent.slice(1), transform) }
    : link);
}

/**
 * Gets a selected link and its parents without persisting temporary editor identifiers.
 * @param links - A group's root links.
 * @param path - The selection from root to leaf.
 * @returns The selected link's trail, or an empty trail after undoing an insertion.
 */
function trailOf(links: MenuLink[], path: number[]) {
  const trail: MenuLink[] = [];
  let current = links;
  for (const i of path) {
    const link = current[i];
    if (!link) return [];
    trail.push(link);
    current = link.children ?? [];
  }
  return trail;
}

/**
 * Lists links at each depth while keeping the editing form outside the nested list.
 * @param props - The sibling links, current path and navigation handler.
 * @returns Compact, labelled buttons with the selected state and audience.
 */
function LinkList({ links, parent = [], selected, onSelect }: {
  links: MenuLink[]; parent?: number[]; selected: string; onSelect: (path: number[]) => void;
}) {
  return <ul className={styles.linkList}>
    {links.map((link, index) => {
      const path = [...parent, index];
      const id = path.join('.');
      const active = selected === id;
      const label = link.label || 'Untitled link';
      const audience = link.enabled === false ? 'Hidden' : audiences[link.audience ?? 'everyone'];
      const Icon = link.enabled === false ? EyeOff : link.audience === 'signed_in' ? Users : Link2;
      return <li key={id}>
        <button type="button" aria-pressed={active} aria-label={'Edit ' + label + ' ' + audience} onClick={() => onSelect(path)}>
          <Icon size={16} aria-hidden="true" />
          <span><strong>{label}</strong>{' '}
            <small>{audience}</small>
          </span>
          {active ? <Check size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
        </button>
        {!!link.children?.length && <LinkList links={link.children} parent={path} selected={selected} onSelect={onSelect} />}
      </li>;
    })}
  </ul>;
}

/**
 * Describes where a group appears, independently of its editable heading.
 * @param slot - Public renderer slot.
 * @returns The fixed menu name or numbered position.
 */
function placement(slot: string) {
  const [kind, n] = slot.split('.');
  if (kind === 'primary') return 'Desktop';
  if (kind === 'legal') return 'Legal';
  const index = Number(n) + 1;
  return kind === 'mobile' ? 'Phone ' + index : 'Column ' + index + (kind === 'sub' ? ' lower' : '');
}

/**
 * Keeps a new menu in the same position as the visitor layout, before the legal links.
 * @param slot - The visitor layout's fixed or numbered position.
 * @returns Its order, with each lower group after the corresponding column.
 */
function slotOrder(slot: string) {
  if (slot === 'primary') return -1;
  if (slot === 'legal') return Number.MAX_SAFE_INTEGER;
  const [kind, index] = slot.split('.');
  return Number(index) * 2 + (kind === 'sub' ? 1 : 0);
}

/**
 * Shows a named reorder pair with a separate destructive action.
 * @param props - The current sibling position, count and mutation callbacks.
 * @returns Keyboard-operable move and remove buttons.
 */
function Actions({ kind, index, count, move, remove }: {
  kind: 'link' | 'group'; index: number; count: number; move: (by: number) => void; remove: () => void;
}) {
  return <div className={styles.actions}>
    <Button size="sm" aria-label={'Move ' + kind + ' up'} disabled={index <= 0} icon={<ArrowUp size={16} />} onClick={() => move(-1)} />
    <Button size="sm" aria-label={'Move ' + kind + ' down'} disabled={index >= count - 1} icon={<ArrowDown size={16} />} onClick={() => move(1)} />
    <Button size="sm" variant="ghost" aria-label={'Remove ' + kind} className={styles.remove} icon={<Trash2 size={16} />} onClick={remove}>Remove</Button>
  </div>;
}

/**
 * Edits one header or footer group with a single focused form for its selected link.
 * @param props - The site part, saved slots and the builder's undoable draft callback.
 * @returns Menu selection, ordering and link settings.
 */
export function MenuFields({ part, groups, change }: {
  part: 'header' | 'footer'; groups: MenuGroup[]; change: (next: MenuGroup[]) => void;
}) {
  const [slot, setSlot] = useState('');
  const [path, setPath] = useState<number[]>([]);
  const [removing, setRemoving] = useState<'link' | 'group' | null>(null);
  const labelRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const prefix = part === 'header' ? 'mobile.' : 'column.';
  const nextSlot = Array.from({ length: 16 }, (_, i) => prefix + i).find(value => !groups.some(group => group.slot === value));
  const group = groups.find(item => item.slot === slot) ?? groups[0];
  const trail = group ? trailOf(group.links, path) : [];
  const current = trail.at(-1);
  const parentPath = path.slice(0, -1);
  const siblings = trail.at(-2)?.children ?? group?.links ?? [];
  const index = path.at(-1) ?? -1;
  const matching = groups.filter(item => item.slot.split('.')[0] === group?.slot.split('.')[0])
    .sort((a, b) => Number(a.slot.split('.')[1]) - Number(b.slot.split('.')[1]));
  const badLabel = current && (!current.label.trim() || textError.test(current.label));
  const badTarget = current && !validTarget(current.target);
  const badTitle = group && (!group.title.trim() || textError.test(group.title));

  /**
   * Selects a link and focuses its field after the form mounts.
   * @param next - The link's index path.
   * @returns Nothing.
   */
  function select(next: number[]) {
    setPath(next);
    requestAnimationFrame(() => labelRef.current?.focus());
  }
  /**
   * Clears the old link selection when the group changes.
   * @param value - The selected slot.
   * @returns Nothing.
   */
  function choose(value: string) {
    setSlot(value);
    setPath([]);
  }
  /**
   * Saves only the current group's fields into the shared draft.
   * @param fields - Changed heading or links.
   * @returns Nothing.
   */
  function update(fields: Partial<MenuGroup>) {
    change(groups.map(item => item === group ? { ...item, ...fields } : item));
  }
  /**
   * Preserves every sibling when changing one level of the menu.
   * @param parent - Index path to the parent.
   * @param transform - The change to the list of siblings.
   * @returns Nothing.
   */
  function replace(parent: number[], transform: (items: MenuLink[]) => MenuLink[]) {
    if (group) update({ links: changeLinks(group.links, parent, transform) });
  }
  /**
   * Retains the legal-page reference until its displayed label or address changes.
   * @param fields - The changes to the selected link.
   * @returns Nothing.
   */
  function edit(fields: Partial<MenuLink>) {
    replace(parentPath, items => items.map((item, i) => {
      if (i !== index) return item;
      const next = { ...item, ...fields };
      if (fields.target !== undefined || fields.label !== undefined) delete next.page;
      return next;
    }));
  }
  /**
   * Adds a child or top-level link and opens it immediately.
   * @param parent - Index path to the destination list.
   * @param position - Index of the new link.
   * @returns Nothing.
   */
  function add(parent: number[], position: number) {
    replace(parent, items => [...items, { label: '', target: '' }]);
    select([...parent, position]);
  }
  /**
   * Moves a link and all its descendants, keeping its editor selected.
   * @param by - One position up or down.
   * @returns Nothing.
   */
  function moveLink(by: number) {
    replace(parentPath, items => {
      const copy = [...items];
      copy.splice(index + by, 0, ...copy.splice(index, 1));
      return copy;
    });
    setPath([...parentPath, index + by]);
  }
  /**
   * Changes numbered slots because the visitor app ignores the array order.
   * @param by - One position up or down among groups of the same kind.
   * @returns Nothing.
   */
  function moveGroup(by: number) {
    if (!group) return;
    const other = matching[matching.indexOf(group) + by];
    if (!other) return;
    change(groups.map(item => item === group ? { ...other, slot: group.slot } :
      item === other ? { ...group, slot: other.slot } : item));
    setSlot(other.slot);
  }
  /**
   * Removes a confirmed override or the selected link tree as one undoable change.
   * @returns Nothing.
   */
  function remove() {
    if (removing === 'group') {
      const next = groups.filter(item => item !== group);
      change(next);
      choose(next[0]?.slot ?? '');
    } else {
      replace(parentPath, items => items.filter((_, i) => i !== index));
      setPath(parentPath);
    }
    setRemoving(null);
  }
  return <section aria-label="Navigation menus" className={styles.fields}>
    <div className={styles.heading}>
      <h2><ListTree size={18} aria-hidden="true" />Menus</h2>
      <Button size="sm" variant="ghost" icon={<Plus size={16} />}
        disabled={!nextSlot || groups.length >= 32} onClick={() => {
          if (!nextSlot) return;
          const next = [...groups, { slot: nextSlot, title: 'New menu', links: [] }];
          change(next.sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot)));
          choose(nextSlot);
          requestAnimationFrame(() => headingRef.current?.select());
        }}>{part === 'header' ? 'Add mobile menu group' : 'Add footer menu group'}</Button>
    </div>
    {!group ? <p>Add a menu group to start adding links.</p> : <>
      <label>Menu group<select value={group.slot} onChange={event => choose(event.target.value)}>
        {groups.map(item => <option key={item.slot} value={item.slot}>{placement(item.slot)} · {item.title || 'Untitled'}</option>)}
      </select></label>
      {group.slot.includes('.') && <>
        <label>Menu heading<input maxLength={100} ref={headingRef} value={group.title} aria-invalid={badTitle || undefined}
          onChange={e => update({ title: e.target.value })} /></label>
        {badTitle && <p className={styles.warning}>Enter a menu heading without angle brackets.</p>}
        <Actions kind="group" index={matching.indexOf(group)} count={matching.length} move={moveGroup} remove={() => setRemoving('group')} />
      </>}
      <div className={styles.heading}>
        <strong>{group.links.length === 1 ? '1 link' : group.links.length + ' links'}</strong>
        <Button size="sm" icon={<Plus size={15} />} disabled={group.links.length >= 60} onClick={() => add([], group.links.length)}>Add link</Button>
      </div>
      {group.links.length ? <div className={styles.choices}>
        <LinkList links={group.links} selected={current ? path.join('.') : ''} onSelect={select} />
      </div> : <p>This group is empty. Add a link to get started.</p>}
      {current && <fieldset className={styles.linkEditor}>
        <legend>Editing {current.label || 'a new link'}</legend>
        <p>{[group.title, ...trail.slice(0, -1).map(item => item.label || 'Untitled link')].join(' › ')}</p>
        <label>Link label<input ref={labelRef} maxLength={150} value={current.label} aria-invalid={badLabel || undefined}
          onChange={event => edit({ label: event.target.value })} /></label>
        <label>Destination<input maxLength={2048} placeholder="/about-us" value={current.target}
          aria-invalid={badTarget || undefined} aria-describedby={badTarget ? id : undefined}
          onChange={event => edit({ target: event.target.value })} /></label>
        {(badTarget || badLabel) && <p id={id} className={styles.warning}>
          {badLabel ? 'Enter a link label without angle brackets. ' : ''}
          {badTarget ? 'Use a site path such as /about-us or a full web address.' : ''}
        </p>}
        <label>Show to<select value={current.audience ?? 'everyone'} onChange={event => edit({ audience: event.target.value as MenuAudience })}>
          {Object.entries(audiences).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
        </select></label>
        <label className={styles.check}><input type="checkbox" checked={current.enabled !== false}
          onChange={event => edit({ enabled: event.target.checked })} />Show link</label>
        {trail.slice(0, -1).some(item => item.enabled === false) && <p className={styles.warning}>The parent link is hidden.</p>}
        <Actions kind="link" index={index} count={siblings.length} move={moveLink} remove={() => setRemoving('link')} />
        {path.length <= 5 && <Button size="sm" icon={<Plus size={15} />} disabled={(current.children?.length ?? 0) >= 60}
          onClick={() => add(path, current.children?.length ?? 0)}>Add submenu link</Button>}
      </fieldset>}
    </>}
    <ConfirmDialog open={!!removing} tone="danger" onCancel={() => setRemoving(null)} onConfirm={remove}
      title={removing === 'group' ? 'Remove group?' : 'Remove link?'}
      confirmLabel={removing === 'group' ? 'Remove group' : 'Remove link'}
      message={removing === 'group' ? 'Remove “' + group?.title + '” and its links from the draft? Any original menu in this position will return.'
        : 'Remove “' + (current?.label || 'Untitled link') + '” and its submenu from the draft?'} />
  </section>;
}

/**
 * Lets administrators restore site defaults or override individual footer accounts.
 * @param props - The optional social addresses and the draft updater.
 * @returns Social settings with explicit hidden and inherited states.
 */
export function SocialFields({ social, onChange }: { social: SiteSocial; onChange: (value: SiteSocial) => void }) {
  return <details className={styles.extra}>
    <summary><Globe2 size={16} aria-hidden="true" />Social links</summary>
    <div className={styles.fields}>
      <p>Untick a link to use its site default. Leave a custom address empty to hide it.</p>
      {Object.entries(socialNames).map(([name, label]) => {
        const key = name as keyof SiteSocial;
        const custom = Object.hasOwn(social, key);
        const value = social[key] ?? '';
        const invalid = !!value && (!validTarget(value) || !/^https:\/\//i.test(value) || /["']/.test(value));
        return <div key={key}>
          <label className={styles.check}><input type="checkbox" checked={custom} onChange={event => {
            const next = { ...social };
            if (event.target.checked) next[key] = ''; else delete next[key];
            onChange(next);
          }} />Customise {label} link</label>
          {custom && <label>{label} address<input type="url" maxLength={2048} value={value}
            aria-invalid={invalid || undefined} placeholder="https://…" onChange={event => onChange({ ...social, [key]: event.target.value })} /></label>}
          {invalid && <p className={styles.warning}>Use a full HTTPS address without quotation marks.</p>}
        </div>;
      })}
    </div>
  </details>;
}

/**
 * Checks the announcement wording and linked phrase before publication.
 * @param props - The current notice and a draft updater.
 * @returns The notice fields with a readable visibility state.
 */
export function NoticeFields({ notice, onChange, support = false }: { support?: boolean; notice: SiteNotice; onChange: (value: SiteNotice) => void }) {
  const { text, enabled, link_text: phrase, url } = notice;
  const badText = (enabled && !text.trim()) || textError.test(text);
  const badPhrase = (enabled && (!!phrase !== !!url || !text.includes(phrase))) || textError.test(phrase);
  const badUrl = !!url && (!validTarget(url) || /["']/.test(url) || /^http:/i.test(url));
  return <details className={styles.extra} open={!support}>
    <summary><Megaphone size={16} aria-hidden="true" />{support ? 'Support note' : 'Top bar'} <span>{enabled ? 'Visible' : 'Hidden'}</span></summary>
    <div className={styles.fields}>
      <label className={styles.check}><input type="checkbox" checked={enabled} onChange={e => onChange({ ...notice, enabled: e.target.checked })} />{support ? 'Show support note' : 'Show top bar'}</label>
      {!enabled && <p>Hidden from visitors. Your text and link are saved.</p>}
      <label>{support ? 'Support text' : 'Announcement text'}<textarea rows={3} maxLength={300} value={text} aria-invalid={badText || undefined} onChange={e => onChange({ ...notice, text: e.target.value })} /></label>
      {badText && <p className={styles.warning}>Enter plain text before showing this message.</p>}
      <label>Words to link<input maxLength={300} value={phrase} aria-invalid={badPhrase || undefined} onChange={e => onChange({ ...notice, link_text: e.target.value })} /></label>
      <label>Link destination<input maxLength={2048} value={url} aria-invalid={badUrl || undefined} placeholder="/security-updates" onChange={e => onChange({ ...notice, url: e.target.value })} /></label>
      {badPhrase && <p className={styles.warning}>Use the exact words in the message and add a destination, or leave both link fields empty.</p>}
      {badUrl && <p className={styles.warning}>Use a site path or an HTTPS address without quotation marks.</p>}
    </div>
  </details>;
}
