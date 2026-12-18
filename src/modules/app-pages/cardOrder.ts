import { createContext, type DragEvent, type KeyboardEvent } from 'react';
import { isList, type Values } from './pageParts';
import type { AppPage } from './api';
import type { LocalEntry, LocalBlock, LocalList } from './listOps';
import styles from '../builder/Layers.module.css';

export type Move = { path: string; from: string; to?: string; side: 'before' | 'after' };
export type MoveCard = (move: Move) => void;
export const CardOrder = createContext<MoveCard | undefined>(undefined);

/**
 * Reorders one editable list, preserving local identities for its hidden fields and child blocks.
 *
 * @param page - Original editable fields for this page.
 * @param values - Latest draft, including unsaved rows.
 * @param move - Source and optional target identity, both scoped to the same list.
 * @returns The updated list, or nothing for a stale or unchanged move.
 */
export function movedCards(page: AppPage, values: Values, move: Move): LocalList | undefined {
  if (move.side !== 'before' && move.side !== 'after') return;
  const field = page.sections.find(s => !s.locked && s.fields.some(f => f.path === move.path))
    ?.fields.find(f => f.path === move.path);
  if (!field || !isList(field) || field.locked || field.fixed || field.of === 'text') return;
  const items = values[field.path];
  if (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object')) return;
  const rows = items as (LocalEntry | LocalBlock)[];
  const from = rows.findIndex(item => item._id === move.from);
  if (from < 0 || move.to === move.from) return;
  const rest = rows.filter((_,index) => index !== from);
  const neighbour = move.to === undefined ? from + (move.side === 'after' ? 1 : -1)
    : rest.findIndex(item => item._id === move.to);
  if (neighbour < 0 || neighbour >= rows.length) return;
  const to = neighbour + Number(move.to !== undefined && move.side === 'after');
  if (to === from) return;
  rest.splice(to, 0, rows[from]!);
  return rest as LocalList;
}

/**
 * Connects a row to its own list without starting a drag on the surrounding section.
 *
 * @param path - List field path.
 * @param id - Stable identity of the current row.
 * @param move - Change callback, omitted for fixed or read-only lists.
 * @returns Event handlers and drag styling for Layers and the local preview.
 */
export function cardDrag(path:string, id:string, move?:MoveCard) {
  if (!move) return {};
  const clear = (doc:Document) => {
    doc.querySelectorAll<HTMLElement>('[data-card-edge]').forEach(item => { delete item.dataset.cardEdge; });
  };
  const over = (event:DragEvent<HTMLElement>) => {
    const target = event.currentTarget;
    const source = target.ownerDocument.querySelector<HTMLElement>('[data-card-dragging]');
    if (!source) return;
    event.stopPropagation();
    const from = source.dataset.cardMove;
    if (source.dataset.listPath !== path || !from || from === id) { clear(target.ownerDocument); return; }
    event.preventDefault();
    const rect = target.getBoundingClientRect();
    const start = source.getBoundingClientRect();
    const across = start.height > 0 && Math.min(rect.bottom,start.bottom) > Math.max(rect.top,start.top)
      && (rect.left >= start.right || start.left >= rect.right);
    const side = (across ? event.clientX < rect.left + rect.width / 2 : event.clientY < rect.top + rect.height / 2)
      ? 'before' : 'after';
    const edge = across ? (side === 'before' ? 'left' : 'right') : side;
    if (target.dataset.cardEdge !== edge) { clear(target.ownerDocument); target.dataset.cardEdge = edge; }
    if (event.type === 'drop') {
      clear(target.ownerDocument);
      delete source.dataset.cardDragging;
      move({path,from,to:id,side});
    }
  };
  return {
    'data-card-move':id, 'data-list-path':path, draggable:true, className:styles.cardMove,
    onDragStart(event:DragEvent<HTMLElement>) {
      event.stopPropagation();
      event.currentTarget.dataset.cardDragging = '';
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('application/x-sniff-entry',id);
    },
    onDragEnd(event:DragEvent<HTMLElement>) {
      event.stopPropagation();
      delete event.currentTarget.dataset.cardDragging;
      clear(event.currentTarget.ownerDocument);
    },
    onDragOver:over, onDrop:over,
    onDragLeave(event:DragEvent<HTMLElement>) {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) delete event.currentTarget.dataset.cardEdge;
    },
    onKeyDown(event:KeyboardEvent<HTMLElement>) {
      if (event.defaultPrevented || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowUp','ArrowDown'].includes(event.key) || !(event.target instanceof Element) ||
          event.target.closest('input,textarea,select,[contenteditable],[data-editor-kind]')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) move({path,from:id,side:event.key === 'ArrowUp' ? 'before' : 'after'});
    },
  };
}

/**
 * Resolves a drop against the original order so the source never changes the target index mid-drag.
 *
 * @param entries - Items in the current list.
 * @param move - String indices for this editor-only list.
 * @returns The reordered list and destination, or nothing for a cancelled or invalid drop.
 */
export function movedItems<T>(entries:T[], move:Move) {
  const from = Number(move.from);
  const target = Number(move.to);
  if (!Number.isInteger(from) || from < 0 || from >= entries.length) return;
  if (move.to !== undefined && (!Number.isInteger(target) || target < 0 || target >= entries.length)) return;
  const to = move.to === undefined ? from + (move.side === 'after' ? 1 : -1)
    : target + Number(move.side === 'after') - Number(from < target);
  if (to < 0 || to >= entries.length || to === from) return;
  const next = entries.slice();
  next.splice(to,0,...next.splice(from,1));
  return {next,from,to};
}
