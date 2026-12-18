import { useQueryClient } from '@tanstack/react-query';

/**
 * Refreshes everything that shows a page's versions after one of them changed.
 *
 * @returns A function that asks for them all again.
 */
export function useRefreshVersions() {
  const cache = useQueryClient();
  return () => Promise.all([['builder-entry'], ['builder-history'], ['builder-pages'], ['app-pages'], ['builder-canvas-parts']]
    .map(queryKey => cache.invalidateQueries({ queryKey })));
}
