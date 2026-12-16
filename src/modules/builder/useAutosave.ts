import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/http';

const AFTER_LAST_CHANGE = 5000;
const AFTER_NO_ANSWER = 30_000;

interface Options<T> {
  value: T;
  dirty: boolean;
  /** True while nothing may be sent: another save, a template preview, a conflict or no connection. */
  paused: boolean;
  send: (value: T) => Promise<void>;
  /** Called when the server answered and said no, so sending the same document again is pointless. */
  refused: (failure: unknown, value: T) => void;
}

/**
 * Saves an editor's document to the server 5 seconds after its last change. A save that gets no answer is
 * tried again after 30 seconds; a refused one waits for the next change.
 *
 * @param options - The document, when it may be sent, and how.
 * @returns When it last saved, whether the last try got no answer, and `settled`, which waits for a
 *   running save so another save never races it for the same revision.
 */
export function useAutosave<T>({ value, dirty, paused, send, refused }: Options<T>) {
  const [running, setRunning] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [stopped, setStopped] = useState<{ value: T; again: boolean } | null>(null);
  const flight = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef({ send, refused });
  useEffect(() => { latest.current = { send, refused }; });
  const unanswered = Boolean(stopped?.again);
  const held = paused || running || !dirty || (stopped?.value === value && !stopped.again);
  const wait = unanswered && stopped?.value === value ? AFTER_NO_ANSWER : AFTER_LAST_CHANGE;
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => {
      setRunning(true);
      flight.current = latest.current.send(value).then(() => {
        setSavedAt(new Date());
        setStopped(null);
      }, (failure: unknown) => {
        const again = !(failure instanceof ApiError) || failure.status === 0 || failure.status >= 500;
        setStopped({ value, again });
        if (!again) latest.current.refused(failure, value);
      }).finally(() => setRunning(false));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [held, wait, value, stopped]);
  const settled = useCallback(() => flight.current, []);
  return { savedAt, failed: unanswered, settled };
}
