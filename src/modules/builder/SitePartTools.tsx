import { useState } from 'react';
import {
  AppWindow, ChevronRight, Copyright, EyeOff, Globe2, Image, Layers, LifeBuoy,
  ListTree, MapPin, Megaphone, Monitor, Plus, Smartphone, type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { BuilderPictureField } from './BuilderPictureField';
import { EditorPopover } from './EditorPopover';
import { FooterFields, type FooterArea } from './FooterFields';
import { MenuFields, NoticeFields, SocialFields } from './MenuFields';
import type { BuilderContent, MenuGroup } from './layers';
import { menuPlacement, nextGroup } from './menuSlots';
import styles from './SharedPart.module.css';

type Part = 'header' | 'footer';
export type SiteSelection = { target: string; from: 'canvas' | 'tools' };
interface Props {
  part: Part;
  content: BuilderContent;
  change: (value: BuilderContent) => void;
  defaultNotice?: BuilderContent['notice'];
}

const areas = {
  brand: ['Logo and columns', Image],
  apps: ['App downloads', AppWindow],
  locations: ['Popular locations', MapPin],
  legal: ['Copyright and links', Copyright],
  support: ['Support note', LifeBuoy],
  phone: ['Phone navigation', Smartphone],
  social: ['Social links', Globe2],
} satisfies Record<FooterArea | 'social', [string, LucideIcon]>;

/**
 * Lists the design elements even when a visibility rule hides them on the canvas.
 *
 * @param props - The private document, editing shortcuts and simulated visitor.
 * @returns An accessible design panel with a separate row for each saved menu.
 */
export function SitePartNavigator({ part, content, change, defaultNotice, member, audience, open, active, addSection }: Props & {
  member: boolean; audience: (value: boolean) => void; open: (target: string) => void; active?: string; addSection: () => void;
}) {
  const header = part === 'header';
  const groups = content.navigation ?? [];
  const options = content.footer_settings;
  const disabled: Partial<Record<keyof typeof areas, boolean>> = {
    brand: options?.show_logo === false, apps: options?.show_store === false,
    locations: options?.show_locations === false, legal: options?.show_copyright === false,
    support: options?.support?.enabled === false, social: options?.show_social === false,
  };
  const available = nextGroup(part, groups);
  const row = (key: string, title: string, Icon: LucideIcon, hint?: string, hidden = false) =>
    <button key={key} type="button" className={styles.partRow} aria-haspopup="dialog" aria-label={'Edit ' + title.charAt(0).toLowerCase() + title.slice(1)}
      aria-current={active === key || active?.startsWith(key + ':') || undefined} onClick={() => open(key)}>
      <Icon size={17} aria-hidden="true" /><span>{title}{hint && <small>{hint}</small>}</span>
      {hidden && <small className={styles.hiddenLabel}><EyeOff size={13} />Hidden</small>}
      <ChevronRight size={15} aria-hidden="true" />
    </button>;
  const groupRow = (group: MenuGroup) => row('menu:' + group.slot, group.title || 'Untitled menu',
    group.slot === 'primary' ? Monitor : group.slot.startsWith('mobile.') ? Smartphone : ListTree,
    menuPlacement(group.slot) + ' · ' + group.links.length + (group.links.length === 1 ? ' link' : ' links'),
    !header && (group.slot === 'legal' ? options?.show_legal === false : options?.show_columns === false));
  return <div className={styles.navigator}>
    <div className={styles.fields}>
      <label>Preview as<select value={member ? 'member' : 'guest'} onChange={event => audience(event.target.value === 'member')}>
        <option value="guest">Signed-out visitor</option><option value="member">Signed-in member</option>
      </select></label>
    </div>
    <div className={styles.partGroup}>
      <h2>{header ? 'Header' : 'Footer'}</h2>
      {header ? <>
        {row('notice', 'Top bar', Megaphone, undefined, !(content.notice ?? defaultNotice)?.enabled)}
        {row('brand', 'Site logo', Image, 'Logo and sharing image')}
      </> : <>
        {row('content', 'Footer content', Layers, 'Visibility and all settings', options?.show_footer === false)}
        {row('brand', 'Logo and columns', Image, undefined, disabled.brand)}
      </>}
    </div>
    <div className={styles.partGroup}>
      <h2>Menus</h2>
      {groups.map(groupRow)}
      {available && <button type="button" className={styles.newGroup} aria-haspopup="dialog" onClick={() => {
        change({ ...content, navigation: available.groups });
        open('menu:' + available.slot);
      }}><Plus size={16} aria-hidden="true" />{available.label}</button>}
    </div>
    {!header && <div className={styles.partGroup}>
      <h2>Footer elements</h2>
      {(['apps', 'locations', 'legal', 'support', 'social', 'phone'] as const).map(key =>
        row(key, areas[key][0], areas[key][1], undefined, disabled[key]))}
    </div>}
    <button type="button" className={styles.newGroup} onClick={addSection}><Plus size={16} aria-hidden="true" />Add custom section</button>
  </div>;
}

/**
 * Opens only the chosen fields. The menu path refers to the unfiltered draft, including hidden links.
 *
 * @param props - A local selection and the builder's undoable document updater.
 * @returns A focused editor, or nothing for an unknown selection.
 */
export function SitePartDialog({ part, content, defaultNotice, change, selection, close }: Props & {
  selection: SiteSelection; close: () => void;
}) {
  const { target, from } = selection;
  const [kind, slot, indices] = target.split(':');
  const groups = content.navigation ?? [];
  const [knownMenu] = useState(() => groups.some(group => group.slot === slot));
  const footer = part === 'footer';
  let title: string;
  let fields;
  if (kind === 'menu' && knownMenu) {
    title = 'Edit menu';
    const path = indices && /^\d{1,2}(?:\.\d{1,2}){0,5}$/.test(indices) ? indices.split('.').map(Number) : [];
    fields = <MenuFields part={part} groups={groups} initialSlot={slot} initialPath={path}
      change={navigation => change({ ...content, navigation })} />;
  } else if (!footer && (target === 'content' || target === 'notice')) {
    title = 'Edit top bar';
    fields = <NoticeFields notice={content.notice ?? defaultNotice ?? { enabled: false, text: '', link_text: '', url: '' }}
      onChange={notice => change({ ...content, notice })} />;
  } else if (!footer && target === 'brand') {
    title = 'Edit site logo';
    fields = <div className={styles.fields}>
      <BuilderPictureField label="Site logo" value={content.brand?.logo ?? ''} change={logo => change({ ...content, brand: { ...content.brand, logo } })} />
      <BuilderPictureField label="Default share picture" value={content.brand?.share_image ?? ''} change={share_image => change({ ...content, brand: { ...content.brand, share_image } })} />
    </div>;
  } else if (footer && target === 'social') {
    title = 'Edit social links';
    fields = <SocialFields expanded social={content.social ?? {}} onChange={social => change({ ...content, social })} />;
  } else if (footer && (target === 'content' || Object.hasOwn(areas, target))) {
    const focus = target === 'content' ? undefined : target as FooterArea;
    title = focus ? 'Edit ' + areas[focus][0].toLowerCase() : 'Edit footer content';
    fields = <>
      {(!focus || focus === 'phone') && <div className={styles.fields}>
        <label className={styles.check}><input type="checkbox"
          checked={content.phone_menus ?? Boolean(groups.length || Object.keys(content.social ?? {}).length)}
          onChange={event => change({ ...content, phone_menus: event.target.checked })} />Show footer menus on phones</label>
      </div>}
      <FooterFields focus={focus} value={content.footer_settings ?? {}} change={footer_settings => change({ ...content, footer_settings })} />
    </>;
  } else return null;
  return <EditorPopover open title={title} backLabel={from === 'canvas' ? 'Back to canvas' : 'Back to ' + part}
    onClose={close} actions={<Button onClick={close}>Done</Button>}>
    {fields}
  </EditorPopover>;
}
