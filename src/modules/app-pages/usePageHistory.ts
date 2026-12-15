import { useCallback, useState } from 'react';
import { DESIGN_PATH, withFieldChange } from './nativeDesign';
import type { Value, Values } from './pageParts';

interface History {
  previous: Values[];
  current: Values;
  next: Values[];
  field?: string;
  changed?: number;
}

const limit = 40;

/**
 * Keeps undo and redo inside the current editor. A list and its dependent layout
 * are one snapshot, so a card never loses its children during a reversal.
 *
 * @returns The working fields and operations for editing, restoring and navigating history.
 */
export function usePageHistory() {
  const [history, setHistory] = useState<History>({ previous: [], current: {}, next: [] });

  const reset = useCallback((current: Values) => {
    setHistory({ previous: [], current, next: [] });
  }, []);

  const update = useCallback((path: string, value: Value) => {
    const now = Date.now();
    setHistory(old => {
      const current = withFieldChange(old.current, path, value);
      if (current === old.current) return old;
      const field = typeof value === 'string' && path !== DESIGN_PATH ? path : undefined;
      const typing = field && old.field === field && now - (old.changed ?? 0) < 750;
      return {
        previous: typing ? old.previous : [...old.previous.slice(1 - limit), old.current],
        current, next: [], field, changed: now,
      };
    });
  }, []);

  const replace = useCallback((fields: Values) => {
    setHistory(old => ({
      previous: [...old.previous.slice(1 - limit), old.current],
      current: { ...old.current, ...fields }, next: [],
    }));
  }, []);

  const travel = useCallback((direction: 'undo' | 'redo') => {
    setHistory(old => {
      const undo = direction === 'undo';
      const current = undo ? old.previous.at(-1) : old.next[0];
      if (!current) return old;
      return {
        current,
        previous: undo ? old.previous.slice(0, -1) : [...old.previous, old.current],
        next: undo ? [old.current, ...old.next] : old.next.slice(1),
      };
    });
  }, []);

  return { values: history.current, reset, update, replace, travel,
    canUndo: history.previous.length > 0, canRedo: history.next.length > 0 };
}
