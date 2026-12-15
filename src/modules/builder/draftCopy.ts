import { useCallback, useEffect, useRef, useState } from 'react';
import { session } from '@/lib/session';

export interface DraftCopy<T> { at: number; marker: string; value: T }
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const keyOf = (admin: number, id: string) => `sniff-admin-draft:${admin}:${id}`;

/**
 * Keeps one page's unsaved work in this browser, separately for each admin.
 *
 * @param admin - The signed-in admin's id.
 * @param id - The page or shared part being edited.
 * @param marker - The saved version the work started from.
 * @param value - The unsaved document.
 * @returns Whether the browser kept it.
 */
export function writeDraft(admin: number, id: string, marker: string, value: unknown): boolean {
  try {
    localStorage.setItem(keyOf(admin, id), JSON.stringify({ at: Date.now(), marker, value }));
    return true;
  } catch {
    return false;
  }
}

/** Forgets the copy once the work is saved or the admin gives it up. */
export function forgetDraft(admin: number, id: string): void {
  try { localStorage.removeItem(keyOf(admin, id)); } catch { /* Blocked storage holds no copy to remove. */ }
}

/** Reads an admin's own copy of a page, or null when it is missing, damaged or over 30 days old. */
export function readDraft<T>(admin: number, id: string): DraftCopy<T> | null {
  try {
    const copy = JSON.parse(localStorage.getItem(keyOf(admin, id)) ?? 'null') as DraftCopy<T> | null;
    if (!copy || typeof copy.at !== 'number' || typeof copy.marker !== 'string' || typeof copy.value !== 'object' || !copy.value) return null;
    if (Date.now() - copy.at <= MAX_AGE) return copy;
    forgetDraft(admin, id);
    return null;
  } catch {
    return null;
  }
}

/**
 * Copies unsaved work to this browser while an editor is open, and offers it back after a reload,
 * a crash or an ended session.
 *
 * @param options - The page's id, its document, the saved version it started from, whether it has loaded and whether it has unsaved changes.
 * @returns The copy found on opening, whether the current work is kept, and the actions that end a copy.
 */
export function useDraftCopy<T>({ id, value, marker, dirty, ready = true }: { id: string; value: T; marker: string; dirty: boolean; ready?: boolean }) {
  // The account is fixed on opening: by the time an ended session closes the editor it is already gone.
  const [admin] = useState(() => session.user?.id ?? 0);
  const [opened, setOpened] = useState<{ id: string; found: DraftCopy<T> | null }>({ id: '', found: null });
  if (ready && opened.id !== id) {
    const copy = admin ? readDraft<T>(admin, id) : null;
    setOpened({ id, found: copy && JSON.stringify(copy.value) !== JSON.stringify(value) ? copy : null });
  }
  const [kept, setKept] = useState(true);
  const pending = useRef<{ marker: string; value: T } | null>(null);
  const wrote = useRef(false);
  const flush = useCallback(() => {
    if (!pending.current || !admin) return;
    const stored = writeDraft(admin, id, pending.current.marker, pending.current.value);
    pending.current = null;
    wrote.current = true;
    setKept(stored);
  }, [admin, id]);
  useEffect(() => {
    if (!dirty) {
      pending.current = null;
      if (wrote.current) forgetDraft(admin, id);
      wrote.current = false;
      return;
    }
    pending.current = { marker, value };
    const timer = window.setTimeout(flush, 800);
    return () => window.clearTimeout(timer);
  }, [admin, id, dirty, value, marker, flush]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
      flush();
    };
  }, [flush]);
  const forget = useCallback(() => {
    pending.current = null;
    wrote.current = false;
    forgetDraft(admin, id);
    setOpened({ id, found: null });
  }, [admin, id]);
  return { found: opened.id === id ? opened.found : null, kept: kept && admin > 0, forget, taken: () => setOpened({ id, found: null }) };
}
