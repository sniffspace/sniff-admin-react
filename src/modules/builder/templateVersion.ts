import { queryOptions } from '@tanstack/react-query';
import { http } from '@/lib/http';
import type { Layer } from './layers';

/**
 * Shares a single version read between inspection and selection.
 * @param key - The saved template identifier.
 * @param version - The draft or published revision shown in the library.
 * @returns The cancellable query for this exact revision.
 */
export function templateVersion(key: string, version: number) {
  return queryOptions({
    queryKey: ['builder-template-preview', key, version],
    queryFn: ({ signal }) => http.get<{ content: { sections: Layer[] } }>(
      '/builder/template/' + encodeURIComponent(key) + '/versions/' + version, { signal }),
    staleTime: 30000, gcTime: 60000, retry: false,
  });
}
