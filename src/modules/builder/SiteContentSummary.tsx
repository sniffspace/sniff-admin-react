import { Button } from '@/components/ui';
import type { BuilderContent, MenuLink } from './layers';
import styles from './SharedPart.module.css';

type PreviewLink = Omit<MenuLink, 'children'> & { index: number; children: PreviewLink[] };

/**
 * Collects visible links without following destinations or exposing links under a hidden parent.
 * @param links - The configured menu entries.
 * @param member - Whether the preview represents a signed-in member.
 * @returns A filtered tree preserving the draft order and nesting.
 */
function visibleLinks(links: MenuLink[], member: boolean): PreviewLink[] {
  return links.map((link, index) => ({ ...link, index })).filter(link => link.enabled !== false &&
    (!link.audience || link.audience === 'everyone' || link.audience === (member ? 'signed_in' : 'signed_out')))
    .map(link => ({ ...link, children: visibleLinks(link.children ?? [], member) }));
}

/**
 * Shows link destinations as text so inspecting a draft never follows a visitor link.
 * @param props - The visible links at this level.
 * @returns A nested list with an address for each destination.
 */
function PreviewLinks({ links, target, edit }: { links: PreviewLink[]; target: string; edit?: (part: string) => void }) {
  return <ul className={styles.links}>
    {links.map(link => <li key={link.index}>
      {edit ? <button type="button" className={styles.summaryLink} aria-haspopup="dialog"
        aria-label={'Edit link ' + (link.label || 'Untitled link')} onClick={() => edit(target + link.index)}>
        <strong>{link.label || 'Untitled link'}</strong><span>{link.target || 'Destination needed'}</span>
      </button> : <><strong>{link.label || 'Untitled link'}</strong><span>{link.target || 'Destination needed'}</span></>}
      {!!link.children.length && <PreviewLinks links={link.children} target={target + link.index + '.'} edit={edit} />}
    </li>)}
  </ul>;
}

interface Props {
  part: 'header' | 'footer';
  document: BuilderContent;
  member?: boolean;
  phone: boolean;
  edit?: (target: string) => void;
}

/**
 * Shows the current draft in a disconnected canvas and on the revision page.
 * @param props - Site content, simulated device and optional editing shortcut.
 * @returns A read-only summary with the same visibility choices as the visitor.
 */
export function SiteContentSummary({ part, document, member = false, phone, edit }: Props) {
  const footer = part === 'footer';
  const settings = document.footer_settings;
  const hidden = footer && settings?.show_footer === false;
  const options = hidden ? undefined : settings;
  const phoneHidden = footer && phone && document.phone_menus === false;
  const showStore = footer && !phone && options?.show_store !== false &&
    (options?.show_google !== false || options?.show_apple !== false);
  const showSocial = footer && !hidden && !phoneHidden && options?.show_social !== false;
  const social = showSocial ? Object.entries(document.social ?? {}).filter(([, url]) => url) : [];
  const groups = (document.navigation ?? [])
    .filter(group => footer
      ? !phoneHidden && (group.slot === 'legal' ? options?.show_legal !== false : options?.show_columns !== false)
      : phone ? group.slot.startsWith('mobile.') : group.slot === 'primary')
    .map(group => ({ ...group, links: visibleLinks(group.links, member) }))
    .filter(group => group.links.length > 0);
  return <div className={styles.summary}>
    {!footer && document.notice?.enabled && <p className={styles.notice}>{document.notice.text}</p>}
    {footer && options && !phone && <div className={styles.groups}>
      {options.show_logo !== false && options.logo_alt && <p>{options.logo_alt}</p>}
      {showStore && <div>
        {options.download_label && <h3>{options.download_label}</h3>}
        {options.show_google !== false && <p>{options.store_google_name || 'Google Play'}</p>}
        {options.show_apple !== false && <p>{options.store_apple_name || 'App Store'}</p>}
      </div>}
      {options.show_locations !== false && options.popular_locations_title && <h3>{options.popular_locations_title}</h3>}
    </div>}
    {hidden ? <p className={styles.empty}>The standard footer is hidden.</p> : groups.length ? <div className={styles.groups}>
      {groups.map(group => <div key={group.slot}>
        <h3>{group.title || 'Untitled group'}</h3><PreviewLinks links={group.links} target={'menu:' + group.slot + ':'} edit={edit} />
      </div>)}
    </div> : <p className={styles.empty}>{phoneHidden
      ? 'Footer menus are switched off on phones.' : 'No menu links are visible for this device and audience.'}</p>}
    {social.length > 0 && <div className={styles.groups}>{social.map(([name, url]) =>
      <p key={name}><strong>{name === 'tiktok' ? 'TikTok' : name === 'youtube' ? 'YouTube' : name.charAt(0).toUpperCase() + name.slice(1)}</strong> {url}</p>)}</div>}
    {footer && !phone && options?.support?.enabled && <p>{options.support.text}</p>}
    {footer && !phone && options?.show_copyright !== false && options?.copyright &&
      <p>{options.copyright.replaceAll('{year}', String(new Date().getFullYear()))}</p>}
    {phone && footer && settings && <ul className={styles.phoneTabs} aria-label="Phone navigation">
      <li>{settings.tab_explore || 'Explore'}</li><li>{settings.tab_host || 'Wishlist'}</li>
      <li>{settings.tab_bookings || 'Bookings'}</li><li>{settings.tab_chats || 'Chats'}</li>
      <li>{member ? settings.tab_profile || 'Profile' : settings.tab_login || 'Login'}</li>
    </ul>}
    {edit && <Button variant="secondary" aria-haspopup="dialog" onClick={() => edit('content')}>{footer ? 'Customise footer' : 'Customise top bar'}</Button>}
  </div>;
}
