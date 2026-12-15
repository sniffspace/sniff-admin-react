import { cloneLayers } from '../app-pages/nativeDesign';
import type { Catalogue } from './api';
import type { Layer } from './layers';

// Kept in the browser, so a block copied on one page can be pasted on another page or in another tab.
const LAYER_KEY = 'sniff-admin-layer-clipboard';
const STYLE_KEY = 'sniff-admin-style-clipboard';

/** Stores a value for the other tabs of this browser. Returns false when the browser refuses. */
function store(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Reads a stored value back, or null when it is missing or damaged. */
function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** Removes the link to an old app screen: a copy is a new block, not that screen's section. */
function withoutOrigin({ from: _from, ...node }: Layer): Layer {
  return { ...node, ...(node.blocks ? { blocks: node.blocks.map(withoutOrigin) } : {}) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks a stored tree against the blocks this editor can draw. */
function known(value: unknown, catalogue: Catalogue): value is Layer {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.type !== 'string') return false;
  const spec = Object.hasOwn(catalogue, value.type) ? catalogue[value.type] : undefined;
  if (!spec?.versions.includes(Number(value.v))) return false;
  return value.blocks === undefined || (Array.isArray(value.blocks) && value.blocks.every(child => known(child, catalogue)));
}

/**
 * Copies a layer with everything inside it.
 *
 * @param node - The chosen layer.
 * @returns Whether the browser kept the copy.
 */
export const copyLayer = (node: Layer): boolean => store(LAYER_KEY, withoutOrigin(node));

/**
 * Reads the copied layer with new ids, ready to insert.
 *
 * @param catalogue - The blocks this editor supports.
 * @returns The new layer, or null when there is nothing usable to paste.
 */
export function readLayer(catalogue: Catalogue): Layer | null {
  const value = load(LAYER_KEY);
  return known(value, catalogue) ? cloneLayers([value])[0] ?? null : null;
}

/** Copies only a layer's appearance settings. */
export const copyStyle = (node: Layer): boolean => store(STYLE_KEY, node.style ?? {});

/** Reads the copied appearance, or null when none was copied. */
export function readStyle(): Record<string, unknown> | null {
  const value = load(STYLE_KEY);
  return isRecord(value) ? value : null;
}
