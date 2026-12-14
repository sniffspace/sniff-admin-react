import { Button } from '@/components/ui';
import type { MenuAudience, MenuGroup, MenuLink, SiteNotice, SiteSocial } from './layers';
import styles from './Builder.module.css';

const socialNames = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' } as const;

/**
 * Edits the social links used by the site footer with an explicit way to restore site defaults.
 *
 * @param props - The optional URL overrides and a draft update callback.
 * @returns The footer social address controls.
 */
export function SocialFields({ social, onChange }: { social: SiteSocial; onChange: (value: SiteSocial) => void }) {
  return <section className={styles.form} aria-label="Social links"><details><summary>Social links</summary>
    {Object.entries(socialNames).map(([name, label]) => {
      const key = name as keyof SiteSocial;
      const custom = Object.hasOwn(social, key);
      return <fieldset key={key}><legend>{label}</legend>
        <label className={styles.check}><input type="checkbox" checked={custom} onChange={e => {
          const next = { ...social };
          if (e.target.checked) next[key] = ''; else delete next[key];
          onChange(next);
        }} />Customise {label} link</label>
        {custom && <label>{label} address<input type="url" maxLength={2048} value={social[key] ?? ''} placeholder="Leave empty to hide this link" onChange={e => onChange({ ...social, [key]: e.target.value })} /></label>}
      </fieldset>;
    })}
  </details></section>;
}

/** Edits the native header, mobile drawer and footer link lists stored with this shared part. */
export function MenuFields({
  part,
  groups,
  change,
}: {
  part: 'header' | 'footer';
  groups: MenuGroup[];
  change: (next: MenuGroup[]) => void;
}) {
  const update = (index: number, group: MenuGroup) =>
    change(groups.map((item, i) => (i === index ? group : item)));
  const prefix = part === 'header' ? 'mobile.' : 'column.';
  const nextSlot = Array.from({ length: 16 }, (_, i) => prefix + i).find(
    (slot) => !groups.some((g) => g.slot === slot)
  );
  return (
    <section aria-label="Navigation menus" className={styles.form}>
      <h2>Menus</h2>
      <Button
        disabled={!nextSlot || groups.length >= 32}
        onClick={() => {
          if (nextSlot) change([...groups, { slot: nextSlot, title: 'New menu', links: [] }]);
        }}
      >
        {part === 'header' ? 'Add mobile menu group' : 'Add footer menu group'}
      </Button>
      {groups.map((group, i) => (
        <details key={group.slot}>
          <summary>
            {group.title} ({group.links.length})
          </summary>
          <fieldset>
            <legend>{group.title}</legend>
            {group.slot.includes('.') && (
              <label>
                Menu heading
                <input
                  maxLength={100}
                  value={group.title}
                  onChange={(e) => update(i, { ...group, title: e.target.value })}
                />
              </label>
            )}
            <MenuLinks links={group.links} depth={0} onChange={links => update(i, { ...group, links })} />
          </fieldset>
        </details>
      ))}
    </section>
  );
}

/**
 * Edits the links at one level and keeps sibling ordering explicit.
 *
 * @param props - Menu links, nesting level and replacement callback.
 * @returns The editable destinations and controls for this level.
 */
function MenuLinks({ links, depth, onChange }: {
  links: MenuLink[]; depth: number; onChange: (links: MenuLink[]) => void;
}) {
  return <>
    {links.map((link, index) => {
      const edit = (next: MenuLink) => onChange(links.map((item, i) => i === index ? next : item));
      const move = (by: number) => {
        const next = [...links];
        next.splice(index + by, 0, ...next.splice(index, 1));
        onChange(next);
      };
      return <fieldset key={index}>
        <legend>{(depth ? 'Submenu link ' : 'Link ') + (index + 1)}</legend>
        <label>Link label<input maxLength={150} value={link.label} onChange={e => {
          const next = { ...link, label: e.target.value };
          delete next.page;
          edit(next);
        }} /></label>
        <label>Destination<input maxLength={2048} value={link.target} placeholder="/about-us" onChange={e => {
          const next = { ...link, target: e.target.value };
          delete next.page;
          edit(next);
        }} /></label>
        <label>Show to<select value={link.audience ?? 'everyone'} onChange={e => edit({ ...link, audience: e.target.value as MenuAudience })}>
          <option value="everyone">Everyone</option><option value="signed_in">Signed-in members</option><option value="signed_out">Signed-out visitors</option>
        </select></label>
        <label className={styles.check}><input type="checkbox" checked={link.enabled !== false} onChange={e => edit({ ...link, enabled: e.target.checked })} />Show link</label>
        <div className={styles.bar}>
          <Button size="sm" disabled={index === 0} onClick={() => move(-1)}>Move up</Button>
          <Button size="sm" disabled={index === links.length - 1} onClick={() => move(1)}>Move down</Button>
          <Button size="sm" onClick={() => onChange(links.filter((_, i) => i !== index))}>Remove link</Button>
        </div>
        {depth < 5 && <MenuLinks links={link.children ?? []} depth={depth + 1} onChange={children => edit({ ...link, children })} />}
      </fieldset>;
    })}
    <Button size="sm" disabled={links.length >= 60} onClick={() => onChange([...links, { label: '', target: '' }])}>
      {depth ? 'Add submenu link' : 'Add link'}
    </Button>
  </>;
}

/**
 * Edits the announcement shown above the visitor site.
 *
 * @param props - The current notice and a draft update callback.
 * @returns A group of labelled announcement controls.
 */
export function NoticeFields({ notice, onChange }: { notice: SiteNotice; onChange: (value: SiteNotice) => void }) {
  return <section className={styles.form} aria-label="Site announcement">
    <details><summary>Site announcement</summary><fieldset><legend>Announcement</legend>
      <label className={styles.check}><input type="checkbox" checked={notice.enabled} onChange={e => onChange({ ...notice, enabled: e.target.checked })} />Show announcement</label>
      <label>Announcement text<textarea maxLength={300} value={notice.text} onChange={e => onChange({ ...notice, text: e.target.value })} /></label>
      <label>Words to link<input maxLength={300} value={notice.link_text} onChange={e => onChange({ ...notice, link_text: e.target.value })} /></label>
      <label>Link destination<input maxLength={2048} value={notice.url} placeholder="/security-updates" onChange={e => onChange({ ...notice, url: e.target.value })} /></label>
    </fieldset></details>
  </section>;
}
