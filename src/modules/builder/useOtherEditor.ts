import { useEffect, useState } from 'react';
import { builderApi, type BuilderKind } from './api';

// The server forgets a notice after two minutes, so one missed beat never hides an open editor.
const BEAT = 45_000;

/**
 * Tells other admins that this page is open and learns whether one of them has it open too.
 * A failed beat is ignored: the saved version's own check still prevents one save replacing another.
 *
 * @param kind - A page, a shared part or a library entry.
 * @param key - The page's key.
 * @param allowed - Whether this admin may use the builder's editing notice.
 * @returns Whether another admin is editing the same page.
 */
export function useOtherEditor(kind: BuilderKind, key: string, allowed = true): boolean {
  const [other, setOther] = useState(false);
  useEffect(() => {
    if (!allowed) return;
    let open = true;
    const beat = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        // Read first: the server keeps one name, and marking replaces it with ours.
        const editing = await builderApi.editingNow(kind, key);
        if (!open) return;
        setOther(Boolean(editing));
      } catch { /* The next beat tries again. */ }
      if (open) await builderApi.markEditing(kind, key).catch(() => {});
    };
    void beat();
    const timer = window.setInterval(() => void beat(), BEAT);
    return () => {
      open = false;
      window.clearInterval(timer);
      void builderApi.stopEditing(kind, key).catch(() => {});
    };
  }, [kind, key, allowed]);
  return other;
}
