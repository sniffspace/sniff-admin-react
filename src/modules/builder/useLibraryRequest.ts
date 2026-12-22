import { useCallback, useReducer } from 'react';
import type { LibraryMode } from './DesignLibrary';

/**
 * Gives each explicit tool request a fresh library view in both editors.
 * A library opened on Templates can still be mounted with its Blocks panel showing.
 *
 * @param choose - Sets the editor panel without changing the draft or insertion point.
 * @returns The library key and a stable tool launcher.
 */
export function useLibraryRequest(choose: (mode: LibraryMode | null) => void) {
  const [visit, advance] = useReducer((current: number) => current + 1, 0);
  const request = useCallback((mode: LibraryMode | null) => {
    if (mode) advance();
    choose(mode);
  }, [choose]);
  return [visit, request] as const;
}
