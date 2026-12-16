import { createContext } from 'react';
import type { Permission } from '@/types';

export type Choices = Record<string, string[]>;
export interface Snapshot {
  enabled: boolean;
  personal: Choices;
  defaults: Choices;
}
export interface Field {
  key: string;
  label: string;
  group?: string;
  alwaysVisible?: boolean;
}
export interface ColumnSession {
  list: string;
  label: string;
  permission: Permission;
  state?: Snapshot;
  failed: boolean;
  retry: () => void;
  targetRole?: number;
  queryKey: readonly (string | number)[];
  ownRole: number;
  toolbar: HTMLSpanElement | null;
  setToolbar: (element: HTMLSpanElement | null) => void;
}
export const ColumnContext = createContext<ColumnSession | null>(null);

/**
 * Intersects preferences with the authorised schema. New fields start visible.
 * @param fields - Permitted fields supplied by this table.
 * @param hidden - Saved or temporary hidden keys.
 * @returns Only hideable keys, leaving at least one meaningful column.
 */
export function normaliseHidden(fields: readonly Field[], hidden: readonly string[]) {
  const requested = new Set(hidden);
  const result = new Set(fields.filter(item => !item.alwaysVisible && requested.has(item.key)).map(item => item.key));
  if (fields[0] && fields.every(item => result.has(item.key))) result.delete(fields[0].key);
  return result;
}

/**
 * Resolves the saved view for the current account. An empty personal array explicitly shows all.
 * @param session - The current account and list snapshot.
 * @returns Hidden keys without modifying the shared cache.
 */
export function hiddenFor(session: ColumnSession | null): string[] {
  if (!session?.state?.enabled) return [];
  return session.state.personal[session.list] ?? session.state.defaults[session.list] ?? [];
}
