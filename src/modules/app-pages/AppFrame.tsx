import { useEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import { ExternalLink, RotateCw } from 'lucide-react';
import type { Device } from './pageParts';
import styles from './AppFrame.module.css';

/* Pages (owner, 8 Dec 2026: the preview must be the page exactly as the app shows it). The app's own
   page in a frame, at the size a computer or a phone gives it: a computer's 1440 pixels are scaled
   down to fit, so the app lays the page out as it does on a computer, not as it would in a narrow box. */

/** The window the app is given on each device: a common laptop and a common phone. */
export const APP_WINDOW: Record<Device, { width: number; height: number }> = {
  computer: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
};

/**
 * The address the frame opens: the same page with page_frame=1, which the app reads as "the page alone",
 * without the site's header and footer (owner, 8 Dec 2026: they are not part of what is edited here).
 *
 * @param {string} src - The page's address.
 * @returns {string} The address with page_frame=1, or the address unchanged when it cannot be read.
 */
function frameAddress(src: string): string {
  try {
    const url = new URL(src);
    url.searchParams.set('page_frame', '1');
    return url.toString();
  } catch {
    return src;
  }
}

/**
 * The address as the bar shows it: no scheme, and no preview ticket (it means nothing to a person).
 *
 * @param {string} src - The page's address.
 * @returns {{ host: string, path: string }} The site and the page's path.
 */
function shownAddress(src: string): { host: string; path: string } {
  try {
    const url = new URL(src);
    return { host: url.host, path: url.pathname };
  } catch {
    return { host: '', path: src };
  }
}

/**
 * The app's own page in a browser-like frame, scaled to fit the space it is given.
 *
 * @param {object} props - The frame's settings.
 * @param {string} props.src - The page's address in the app.
 * @param {Device} props.device - The device whose window the app is given.
 * @param {string} props.title - What the frame shows, for screen readers.
 * @param {string} [props.tag] - A short word beside the address, such as "Draft".
 * @param {Ref<HTMLIFrameElement>} [props.frameRef] - The frame itself, for a page that talks to it.
 * @param {() => void} [props.onLoad] - Told each time the app's page has loaded.
 * @returns {JSX.Element} The framed page.
 */
export function AppFrame({ src, device, title, tag, frameRef, onLoad }: { src: string; device: Device; title: string; tag?: string; frameRef?: Ref<HTMLIFrameElement>; onLoad?: () => void }) {
  const holder = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const size = APP_WINDOW[device];

  useEffect(() => {
    const element = holder.current;
    if (!element) return undefined;
    const measure = () => setRoom(element.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Never wider than the space, never larger than the window itself; unknown space (a test) shows it as it is.
  // The window's border takes two pixels of the space.
  const scale = room > 2 ? Math.min(1, (room - 2) / size.width) : 1;
  const frameKey = `${src}#${reloads}`;
  const loading = loadedSrc !== frameKey;
  const address = shownAddress(src);

  return (
    <div className={styles.frame} ref={holder}>
      <div className={styles.window} data-device={device}>
        <div className={styles.bar}>
          <span className={styles.dots} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className={styles.address} title={`${address.host}${address.path}`}>
            {address.host}
            <strong>{address.path}</strong>
          </span>
          {tag ? <span className={styles.tag}>{tag}</span> : null}
          <button type="button" className={styles.barButton} aria-label="Load the page again" title="Load the page again" onClick={() => setReloads((count) => count + 1)}>
            <RotateCw size={16} aria-hidden="true" />
          </button>
          <a className={styles.barButton} href={src} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden="true" />
            <span className={styles.openLabel}>Open in a new tab</span>
            <span className={styles.srOnly}> (opens a new tab)</span>
          </a>
        </div>
        <div className={styles.viewport} style={{ width: Math.round(size.width * scale), height: Math.round(size.height * scale) }}>
          <iframe
            key={frameKey}
            ref={frameRef}
            src={frameAddress(src)}
            title={title}
            style={{ width: size.width, height: size.height, transform: scale === 1 ? undefined : `scale(${scale})` }}
            onLoad={() => {
              setLoadedSrc(frameKey);
              onLoad?.();
            }}
          />
          {loading ? (
            <div className={styles.loading} role="status" aria-label="Opening the page in the app">
              <span />
              <span />
              <span />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
