import { useState } from 'react';
import { Image, MapPin, Copyright, Smartphone } from 'lucide-react';
import { BuilderPictureField } from './BuilderPictureField';
import { NoticeFields } from './MenuFields';
import type { FooterSettings } from './layers';
import styles from './SharedPart.module.css';

export type FooterArea = 'brand' | 'apps' | 'locations' | 'legal' | 'phone' | 'support';

/**
 * Edits footer branding, app buttons and text independently of navigation and social links.
 * @param props - The current draft settings and change handler.
 * @returns Expandable groups that preserve values when visibility changes.
 */
export function FooterFields({ value, change, focus }: { focus?: FooterArea; value: FooterSettings; change: (next: FooterSettings) => void }) {
  const [picture, setPicture] = useState(focus === 'brand');
  const update = (key: keyof FooterSettings, next: string | boolean) => change({ ...value, [key]: next });
  const toggle = (key: keyof FooterSettings, label: string) => (
    <label className={styles.check}><input type="checkbox" checked={value[key] !== false}
      onChange={event => update(key, event.target.checked)} />{label}</label>
  );
  const field = (key: keyof FooterSettings, label: string, max: number) => {
    const text = String(value[key] ?? '');
    const url = key.endsWith('_url');
    const wrong = url ? Boolean(text && (!URL.canParse(text) || !/^https:\/\//i.test(text) ||
      /[\s"'<>\\]/.test(text) || new URL(text).username || new URL(text).password))
      : /[<>{}]|\p{Cc}/u.test(key === 'copyright' ? text.replaceAll('{year}', '') : text);
    return <div>
      <label>{label}<input maxLength={max} value={text} type={url ? 'url' : 'text'}
        placeholder={url ? 'Use the original store address' : undefined} aria-invalid={wrong || undefined}
        onChange={event => update(key, event.target.value)} /></label>
      {wrong && <p className={styles.warning}>{url ? 'Enter a secure HTTPS address.' : 'Check the brackets in this text.'}</p>}
    </div>;
  };
  return <>
    {!focus && <div className={styles.fields}>
      {toggle('show_footer', 'Show standard footer')}
      <p>Custom sections and phone navigation remain available when the standard footer is hidden.</p>
    </div>}
    {(!focus || focus === 'brand') && <details className={styles.extra} open={focus === 'brand'}>
      <summary><Image size={16} aria-hidden="true" />Logo and columns</summary>
      <div className={styles.fields}>
        {toggle('show_columns', 'Show menu columns')}
        {toggle('show_logo', 'Show footer logo')}
        {field('logo_alt', 'Logo description', 150)}
        <button type="button" aria-expanded={picture} onClick={() => setPicture(!picture)}>
          {picture ? 'Close logo settings' : 'Change footer logo'}
        </button>
        {picture && <BuilderPictureField label="Footer logo" value={value.logo ?? ''} change={url => update('logo', url)} />}
        <p>An empty logo uses the site logo.</p>
      </div>
    </details>}
    {(!focus || focus === 'apps') && <details className={styles.extra} open={focus === 'apps'}>
      <summary><Smartphone size={16} aria-hidden="true" />App downloads</summary>
      <div className={styles.fields}>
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
      </div>
    </details>}
    {(!focus || focus === 'locations') && <details className={styles.extra} open={focus === 'locations'}>
      <summary><MapPin size={16} aria-hidden="true" />Popular locations</summary>
      <div className={styles.fields}>
        {toggle('show_locations', 'Show popular locations')}
        {field('popular_locations_title', 'Locations heading', 150)}
        {field('popular_locations_loading', 'Loading message', 300)}
        {field('popular_locations_empty', 'Empty message', 300)}
        {field('popular_locations_error', 'Error message', 300)}
        <p>Locations and space counts come from the current listings.</p>
      </div>
    </details>}
    {(!focus || focus === 'legal') && <details className={styles.extra} open={focus === 'legal'}>
      <summary><Copyright size={16} aria-hidden="true" />Copyright and links</summary>
      <div className={styles.fields}>
        {toggle('show_copyright', 'Show copyright')}
        {field('copyright', 'Copyright text', 300)}
        <p>Use {'{year}'} for the current year.</p>
        {toggle('show_legal', 'Show legal links')}
        {toggle('show_social', 'Show social links')}
      </div>
    </details>}
    {(!focus || focus === 'phone') && <details className={styles.extra} open={focus === 'phone'}>
      <summary><Smartphone size={16} aria-hidden="true" />Phone navigation</summary>
      <div className={styles.fields}>
        <p>Keep each tab short. A blank label uses the original name. Destinations and sign-in rules stay the same.</p>
        {field('tab_explore', 'Explore', 12)}
        {field('tab_host', 'Wishlist', 12)}
        {field('tab_bookings', 'Bookings', 12)}
        {field('tab_chats', 'Chats', 12)}
        {field('tab_profile', 'Profile when signed in', 12)}
        {field('tab_login', 'Profile when signed out', 12)}
      </div>
    </details>}
    {(!focus || focus === 'support') && <NoticeFields support expanded={focus === 'support'} notice={value.support ?? { enabled:false, text:'', link_text:'', url:'' }}
      onChange={support => change({ ...value, support })} />}
  </>;
}
