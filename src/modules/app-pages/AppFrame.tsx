import { useState, type Ref } from 'react';
import { useCanvasFrame } from '../builder/useCanvasFrame';
import type { Device } from './pageParts';
import styles from './AppFrame.module.css';

/* Pages (owner, 8 Dec 2026: the preview must be the page exactly as the app shows it). The app's own
   page in a frame, at the size each device gives it: a computer's 1440 pixels are scaled down to fit,
   so the app lays the page out as it does on a computer, not as it would in a narrow box. */

/** The window the app is given on each device: a common laptop, tablet and phone. */
const APP_WINDOW: Record<Device, { width: number; height: number }> = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 },
};

/**
 * Opens the full visitor page and enables editor messages only on the editing canvas.
 *
 * @param src - The page's address.
 * @param liveEdit - Whether this frame accepts unsaved draft updates.
 * @returns The full visitor address, including any existing draft ticket.
 */
function frameAddress(src: string, liveEdit: boolean): string {
  try {
    const url = new URL(src);
    if (liveEdit) url.searchParams.set('builder_edit', '1');
    else url.searchParams.delete('page_frame');
    return url.toString();
  } catch {
    return src;
  }
}

interface Props {
  /** The page's address in the app. */
  src: string;
  device: Device;
  /** What the frame shows, for screen readers. */
  title: string;
  liveEdit?: boolean;
  waiting?: boolean;
  /** Whether the frame takes all the height it is given, as the page of the editing screen does. */
  fill?: boolean;
  frameRef?: Ref<HTMLIFrameElement>;
  /** Told each time the app's page has loaded. */
  onLoad?: () => void;
}

/**
 * The app's own page, scaled to fit the space it is given.
 *
 * @param props - The address, the device and what to tell the editor.
 * @returns The framed page, with a placeholder until it has loaded.
 */
export function AppFrame({ src, device, title, frameRef, onLoad, waiting, liveEdit = false, fill = liveEdit }: Props) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const size = APP_WINDOW[device];
  const { holder, scale, frameWidth, frameHeight } = useCanvasFrame(size.width, size.height, fill, 0, fill && device === 'desktop');
  return (
    <div className={styles.frame} ref={holder}>
      <div className={styles.viewport} data-frame="" data-device={device} style={{ width: Math.round(frameWidth * scale), height: Math.floor(frameHeight * scale) }}>
        <iframe
          key={src}
          ref={frameRef}
          inert={waiting || undefined}
          src={frameAddress(src, liveEdit)}
          title={title}
          style={{ width: frameWidth, height: frameHeight, transform: scale === 1 ? undefined : `scale(${scale})` }}
          onLoad={() => {
            setLoadedSrc(src);
            onLoad?.();
          }}
        />
        {(waiting ?? (loadedSrc !== src)) && (
          <div className={styles.loading} role="status" aria-label="Opening the page in the app">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </div>
  );
}
