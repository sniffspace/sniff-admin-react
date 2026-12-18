import { useId, useState } from 'react';
import { youtubeId } from '../app-pages/editorUrls';
import { BuilderPictureField } from './BuilderPictureField';
import styles from './BlockFields.module.css';

type Values = Record<string, unknown>;
type Address = { source: 'youtube' | 'vimeo'; video_id: string } | { source: 'storage'; src: string };

/**
 * Converts a pasted public address to the block's portable provider settings.
 *
 * @param input - A video link pasted by the editor.
 * @returns The selected provider and identifier, or null for an incomplete address.
 */
function videoAddress(input: string): Address | null {
  if (input.length > 500 || !/^https:\/\/[^/]/i.test(input) || /[\s\\<>"']/.test(input)) return null;
  const youtube = youtubeId(input);
  if (youtube) return { source: 'youtube', video_id: youtube };
  try {
    const url = new URL(input);
    if (url.username || url.password) return null;
    if (!url.port && ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname)) {
      const route = url.hostname === 'player.vimeo.com' ? /^\/video\/([1-9]\d{0,11})\/?$/ : /^\/([1-9]\d{0,11})\/?$/;
      const id = route.exec(url.pathname)?.[1];
      if (id && !url.searchParams.has('h')) return { source: 'vimeo', video_id: id };
    }
    if (/\.(?:mp4|webm|mov)$/i.test(url.pathname)) return { source: 'storage', src: input };
  } catch {
    return null;
  }
  return null;
}

/**
 * Reconstructs a public link when opening an existing video or undoing a change.
 *
 * @param values - Current block settings.
 * @returns The matching address.
 */
function addressOf(values: Values) {
  if (values.source === 'youtube' && values.video_id) return 'https://www.youtube.com/watch?v=' + values.video_id;
  if (values.source === 'vimeo' && values.video_id) return 'https://vimeo.com/' + values.video_id;
  return typeof values.src === 'string' ? values.src : '';
}

/**
 * Offers a single address field and keeps provider changes together for undo.
 *
 * @param props - Controlled video settings and draft callback.
 * @returns Accessible controls for the video and optional cover.
 */
export function VideoFields({ values, change }: { values: Values; change: (values: Values) => void }) {
  const id = useId();
  const [typing, setTyping] = useState<{ input: string; address: string } | null>(null);
  const current = addressOf(values);
  const input = typing?.address === current ? typing.input : current;
  const parsed = videoAddress(input.trim());
  const invalid = Boolean(input.trim() && !parsed);
  const title = typeof values.title === 'string' ? values.title : '';
  const invalidTitle = Boolean(title && (!title.trim() || /[<>]/.test(title)));

  /**
   * Removes the previous provider even when the replacement is incomplete.
   *
   * @param raw - Address as currently entered.
   */
  function updateAddress(raw: string) {
    const next = { ...values };
    delete next.video_id;
    delete next.src;
    delete next.source;
    const url = raw.trim();
    if (url) Object.assign(next, videoAddress(url) ?? { source: 'storage', src: url });
    setTyping({ input: raw, address: addressOf(next) });
    change(next);
  }

  return <div className={styles.form}>
    <div className={styles.field}>
      <label htmlFor={id + '-title'}>Video title</label>
      <input id={id + '-title'} maxLength={150} value={title} placeholder="A tour of our space"
        aria-invalid={invalidTitle} aria-describedby={invalidTitle ? id + '-title-help' : undefined}
        onChange={event => change({ ...values, title: event.target.value })} />
      {invalidTitle && <small id={id + '-title-help'}>Enter a title without angle brackets.</small>}
    </div>
    <div className={styles.field}>
      <label htmlFor={id + '-address'}>Video address</label>
      <input id={id + '-address'} maxLength={500} value={input} inputMode="url" autoCapitalize="none" spellCheck={false}
        aria-invalid={invalid} aria-describedby={id + '-hint'} placeholder="https://youtu.be/…"
        onChange={event => updateAddress(event.target.value)} onBlur={() => setTyping(null)} />
      <small id={id + '-hint'} role="status">
        {invalid ? 'Check the address. Use a public YouTube or Vimeo link, or an HTTPS video file from your media storage.'
          : parsed?.source === 'youtube' ? 'YouTube video selected.'
          : parsed?.source === 'vimeo' ? 'Vimeo video selected.'
          : 'Paste a YouTube or Vimeo link, or an MP4, WebM or MOV address from your media storage.'}
      </small>
    </div>
    <BuilderPictureField label="Cover picture (optional)" value={typeof values.poster === 'string' ? values.poster : ''}
      change={poster => {
        const next = { ...values };
        if (poster) next.poster = poster;
        else delete next.poster;
        change(next);
      }} />
  </div>;
}
