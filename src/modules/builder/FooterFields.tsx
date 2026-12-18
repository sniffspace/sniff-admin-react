import { useState, type ReactNode } from 'react';
import { Image, MapPin, Copyright, Smartphone, type LucideIcon } from 'lucide-react';
import { BuilderPictureField } from './BuilderPictureField';
import { NoticeFields, SettingsFold } from './MenuFields';
import { SettingSwitch } from './SettingSwitch';
import type { FooterSettings } from './layers';
import styles from './SharedPart.module.css';

export type FooterArea = 'brand' | 'apps' | 'locations' | 'legal' | 'phone' | 'support';

/**
 * Edits footer branding, app buttons and text independently of navigation and social links.
 * @param props - The current draft settings, the change handler, and the one part to show.
 * @returns The chosen part's settings, or every part folded under its name when none is chosen.
 */
export function FooterFields({ value, change, focus }: { focus?: FooterArea; value: FooterSettings; change: (next: FooterSettings) => void }) {
  // The picture library is read only once the logo's settings are in view.
  const [logo, setLogo] = useState(focus === 'brand');
  const update = (key: keyof FooterSettings, next: string | boolean) => change({ ...value, [key]: next });
  const toggle = (key: keyof FooterSettings, label: string) => <SettingSwitch label={label} on={value[key] !== false} change={on => update(key, on)} />;
  const field = (key: keyof FooterSettings, label: string, max: number) => {
    const text = String(value[key] ?? '');
    const url = key.endsWith('_url');
    const wrong = url ? Boolean(text && (!URL.canParse(text) || !/^https:\/\//i.test(text) ||
      /[\s"'<>\\]/.test(text) || new URL(text).username || new URL(text).password))
      : /[<>{}]|\p{Cc}/u.test(key === 'copyright' ? text.replaceAll('{year}', '') : text);
    return <div>
      <label>{label}{max < 300 || url
        ? <input maxLength={max} value={text} type={url ? 'url' : 'text'}
          placeholder={url ? 'Use the original store address' : undefined} aria-invalid={wrong || undefined}
          onChange={event => update(key, event.target.value)} />
        // A whole sentence is shown in full. It is one paragraph on the site, so a line break becomes a space.
        : <textarea rows={1} maxLength={max} value={text} aria-invalid={wrong || undefined}
          onChange={event => update(key, event.target.value.replace(/\s*\n\s*/g, ' '))} />}</label>
      {wrong && <p className={styles.warning}>{url ? 'Enter a secure HTTPS address.' : 'Check the brackets in this text.'}</p>}
    </div>;
  };
  const part = (area: FooterArea, title: string, icon: LucideIcon, settings: ReactNode) => {
    if (focus && focus !== area) return null;
    const body = <div className={styles.fields}>{settings}</div>;
    return focus ? body : <SettingsFold title={title} icon={icon} opened={area === 'brand' ? () => setLogo(true) : undefined}>{body}</SettingsFold>;
  };
  return <>
    {!focus && <div className={styles.fields}>
      {toggle('show_footer', 'Show standard footer')}
      <p>Custom sections and phone navigation remain available when the standard footer is hidden.</p>
    </div>}
    {part('brand', 'Logo and columns', Image, <>
      {toggle('show_columns', 'Show menu columns')}
      {toggle('show_logo', 'Show footer logo')}
      {logo && <BuilderPictureField label="Footer logo" value={value.logo ?? ''} change={url => update('logo', url)} />}
      <p>An empty logo uses the site logo.</p>
      {field('logo_alt', 'Logo description', 150)}
    </>)}
    {part('apps', 'App downloads', Smartphone, <>
      {toggle('show_store', 'Show app downloads')}
      {field('download_label', 'Download heading', 150)}
      {toggle('show_google', 'Show Google Play')}
      {field('store_google_eyebrow', 'Google Play caption', 80)}
      {field('store_google_name', 'Google Play button', 80)}
      {field('google_url', 'Google Play address', 2048)}
      {toggle('show_apple', 'Show App Store')}
      {field('store_apple_eyebrow', 'App Store caption', 80)}
      {field('store_apple_name', 'App Store button', 80)}
      {field('apple_url', 'App Store address', 2048)}
    </>)}
    {part('locations', 'Popular locations', MapPin, <>
      {toggle('show_locations', 'Show popular locations')}
      {field('popular_locations_title', 'Locations heading', 150)}
      {field('popular_locations_loading', 'Loading message', 300)}
      {field('popular_locations_empty', 'Empty message', 300)}
      {field('popular_locations_error', 'Error message', 300)}
      <p>Locations and space counts come from the current listings.</p>
    </>)}
    {part('legal', 'Copyright and links', Copyright, <>
      {toggle('show_copyright', 'Show copyright')}
      {field('copyright', 'Copyright text', 300)}
      <p>Use {'{year}'} for the current year.</p>
      {toggle('show_legal', 'Show legal links')}
      {toggle('show_social', 'Show social links')}
    </>)}
    {part('phone', 'Phone navigation', Smartphone, <>
      <p>Keep each tab short. A blank label uses the original name. Destinations and sign-in rules stay the same.</p>
      {field('tab_explore', 'Explore', 12)}
      {field('tab_host', 'Wishlist', 12)}
      {field('tab_bookings', 'Bookings', 12)}
      {field('tab_chats', 'Chats', 12)}
      {field('tab_profile', 'Profile when signed in', 12)}
      {field('tab_login', 'Profile when signed out', 12)}
    </>)}
    {(!focus || focus === 'support') && <NoticeFields support folded={!focus} notice={value.support ?? { enabled: false, text: '', link_text: '', url: '' }}
      onChange={support => change({ ...value, support })} />}
  </>;
}
