import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { useNavigation } from 'react-router';
import styles from './ScreenLoader.module.css';

const DELAY_MS = 250; // a quick answer never flashes the loader (the app's value)
const MIN_VISIBLE_MS = 300; // once shown, it stays long enough not to blink
const FADE_MS = 160;

/* The app's paw (Ionicons "paw"): four toes and the pad, filled. */
function Paw() {
  return (
    <svg className={styles.paw} viewBox="0 0 512 512" width="100" height="100" aria-hidden="true" focusable="false">
      <ellipse cx="112" cy="232" rx="48" ry="62" transform="rotate(-24 112 232)" />
      <ellipse cx="200" cy="132" rx="50" ry="68" transform="rotate(-8 200 132)" />
      <ellipse cx="312" cy="132" rx="50" ry="68" transform="rotate(8 312 132)" />
      <ellipse cx="400" cy="232" rx="48" ry="62" transform="rotate(24 400 232)" />
      <path d="M256 262c-58 0-146 92-146 158 0 40 28 60 66 60 34 0 54-18 80-18s46 18 80 18c38 0 66-20 66-60 0-66-88-158-146-158z" />
    </svg>
  );
}

/**
 * The customer app's screen loader: the whole window under a light veil with the
 * green paw rocking in the middle. It waits 250 ms before showing, stays at least
 * 300 ms, fades out, and while it shows it takes the clicks (no double saves).
 */
export function ScreenLoader({ visible, label = 'Loading' }: { visible: boolean; label?: string }) {
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const shownAt = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (visible && !shown) {
      timer = setTimeout(() => {
        shownAt.current = Date.now();
        setLeaving(false);
        setShown(true);
      }, DELAY_MS);
    } else if (visible && shown) {
      setLeaving(false);
    } else if (!visible && shown) {
      const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - shownAt.current));
      timer = setTimeout(() => {
        setLeaving(true);
        timer = setTimeout(() => setShown(false), FADE_MS);
      }, wait);
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [visible, shown]);

  if (!shown) return null;
  return createPortal(
    <div className={`${styles.veil} ${leaving ? styles.leaving : ''}`} role="progressbar" aria-label={label} aria-busy="true" style={{ pointerEvents: leaving ? 'none' : 'auto' }}>
      <Paw />
    </div>,
    document.body,
  );
}

/**
 * One loader for the whole admin, like the app: shown while a page is opening and
 * while anything is being saved. Data that is loading shows the page's own skeleton
 * in place instead (TableSkeleton for a list, PageSkeleton for a record) - owner,
 * 26 Nov 2026: "skeleton missing hai" - so the paw never covers it.
 */
export function GlobalLoader() {
  const mutating = useIsMutating();
  /* A query marked silent (a picker's options while typing) never shows a loader. */
  const fetching = useIsFetching({ predicate: (query) => !query.meta?.silent });
  const navigation = useNavigation();
  return (
    <>
      {/* Owner, 30 Nov 2026: a loader whenever the server is doing anything. A read (a list
          re-sorting, a filter, a page of results) shows this slim bar across the top of the
          window, so the screen stays readable; a save still shows the full-window paw. */}
      {fetching > 0 ? <div className={styles.serverBar} data-testid="server-bar" aria-hidden="true" /> : null}
      <ScreenLoader visible={mutating > 0 || navigation.state !== 'idle'} />
    </>
  );
}
