import { useEffect, useRef, type DragEvent as TileDrag } from 'react';
import type { Catalogue } from './api';
import type { Destination } from './InsertPosition';
import { endOfPage, panelTypes, type Placement } from './layerInsertion';
import { findLayer, parentLayer } from './layers';
import styles from './DesignLibrary.module.css';

type Hit = { id: string; top: number; left: number; width: number; height: number };
type Session = { end: () => void; cancel: () => void };

/**
 * Determines the insertion boundary from a validated layer, card or original section.
 *
 * @param hit - Canvas rectangle in client coordinates.
 * @param y - Current pointer height.
 * @param destination - The latest page structure and available cards.
 * @param catalogue - Permitted block types for this page.
 * @param whole - Whether the new block belongs at page level.
 * @returns The exact destination, or null for an unavailable target.
 */
export function blockPosition(hit: Hit, y: number, destination: Destination, catalogue: Catalogue, whole: boolean): Placement | null {
  const { tree, cards } = destination;
  const { id } = hit;
  // An unmarked part of a populated preview must never send a block to an unrelated section.
  if (!id) return tree.order.length ? null : endOfPage;
  const key = id.startsWith('sections/') ? id.split('/')[1]! : id;
  const layer = findLayer(tree.blocks, key);
  if ((!layer && !tree.order.includes(key)) || tree.hidden?.includes(key)) return null;
  const ratio = hit.height ? (y - hit.top) / hit.height : 0.5;
  const side = ratio < 0.5 ? 'before' : 'after';
  if (!whole && !layer) {
    const section = 'sections/' + key + '/enabled';
    // A nested text or picture marker can be more specific than its owning card.
    let path = id;
    while (path.startsWith('sections/') && path !== section) {
      if (cards?.[path]) return {id:path, side:'inside'};
      path = path.slice(0, path.lastIndexOf('/'));
    }
    const border = Math.min(16, hit.height * 0.2);
    const overField = id !== key && id !== section;
    if (cards?.[section] && (overField || (y >= hit.top + border && y <= hit.top + hit.height - border))) {
      return {id:section, side:'inside'};
    }
    if (overField) return null;
  }
  if (!whole && layer) {
    const parent = parentLayer(tree.blocks, key);
    if (parent && panelTypes.has(parent.type)) return { id: key, side:'with' };
    if ((catalogue[layer.type]?.holds || Array.isArray(layer.blocks)) &&
        ((ratio > 0.25 && ratio < 0.75) || !layer.blocks?.length)) return { id:key, side:'inside' };
  }
  return { id:key, side };
}

/**
 * Starts a drag owned by one library. A preview can only report geometry for that drag.
 *
 * @param destination - The current editable tree.
 * @param catalogue - Block types available to this editor.
 * @param insert - The same insertion action used by the keyboard and click controls.
 * @param report - Shows a recoverable failure in the library.
 * @returns The tile drag handlers.
 */
export function useBlockDrag(destination: Destination | undefined, catalogue: Catalogue,
  insert: (kind: string, point?: Placement) => void, report: (message: string) => void) {
  const session = useRef<Session | null>(null);
  const request = useRef(0);
  useEffect(() => () => session.current?.cancel(), []);

  /**
   * Connects the dragged tile to the canvas until drop, cancellation or unmount.
   *
   * @param event - Drag started on the library tile.
   * @param kind - Locally selected block type.
   * @returns Nothing.
   */
  const start = (event: TileDrag<HTMLButtonElement>, kind: string) => {
    const canvas = event.currentTarget.closest('[data-studio="dock"]')?.parentElement
      ?.querySelector<HTMLElement>('[data-builder-canvas]');
    if (!canvas || !destination || !catalogue[kind]) { event.preventDefault(); return; }
    session.current?.cancel();
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-sniff-block', kind);
    report('');
    const abort = new AbortController();
    const options = { signal:abort.signal };
    const guide = document.createElement('div');
    guide.className = styles.dropGuide ?? '';
    guide.hidden = true;
    guide.setAttribute('aria-hidden','true');
    canvas.append(guide);
    canvas.dataset.addingBlock = '';
    let awaiting = false;
    let timer = 0;
    const frame = canvas.querySelector<HTMLIFrameElement>('[data-frame]:not([hidden]) iframe');
    const origin = frame?.src ? new URL(frame.src).origin : '';
    const whole = kind === 'section' || kind === 'saved_section' || Boolean(catalogue[kind]?.top);

    /**
     * Removes temporary listeners and indicators even when the drag ends outside the page.
     *
     * @returns Nothing.
     */
    const cancel = () => {
      abort.abort();
      window.clearTimeout(timer);
      guide.remove();
      delete canvas.dataset.addingBlock;
      session.current = null;
    };
    session.current = { cancel, end: () => { if (!awaiting) cancel(); } };

    /**
     * Marks or commits the same destination, without changing the draft while hovering.
     *
     * @param hit - Validated dimensions of the target.
     * @param y - Height of the pointer.
     * @returns Nothing.
     */
    const show = (hit: Hit, y: number) => {
      const point = blockPosition(hit, y, destination, catalogue, whole);
      if (awaiting) {
        cancel();
        if (point) insert(kind, point);
        else report('Choose a visible block or use Insert position.');
        return;
      }
      guide.hidden = !point;
      if (!point) return;
      const inside = point.side === 'inside' || point.side === 'with';
      const top = hit.top + (point.side === 'after' ? hit.height : 0);
      guide.dataset.side = inside ? 'inside' : point.side;
      Object.assign(guide.style, { left:hit.left+'px', width:hit.width+'px', top:top+'px', height:inside ? hit.height+'px' : '3px' });
    };
    let pending: { key:string; y:number; scale:number; rect:DOMRect } | null = null;
    window.addEventListener('message', event => {
      if (!pending || !frame || event.source !== frame.contentWindow || event.origin !== origin ||
          event.data?.type !== 'sniff:block-hit' || event.data.key !== pending.key) return;
      const hit = event.data.hit;
      if (!hit || typeof hit.id !== 'string' || ![hit.top,hit.left,hit.width,hit.height].every(Number.isFinite) ||
          hit.width <= 0 || hit.height <= 0) return;
      const {rect,scale,y} = pending;
      pending = null;
      show({id: hit.id, left:rect.left + hit.left * scale, top:rect.top + hit.top * scale,
        width:hit.width * scale, height:hit.height * scale}, y);
    }, options);

    /**
     * Uses the pointer's final location, including the scale of an embedded visitor frame.
     *
     * @param drag - A canvas dragover or drop.
     * @returns Nothing.
     */
    const locate = (drag: DragEvent) => {
      if (awaiting || !(drag.target instanceof Element)) return;
      drag.preventDefault();
      drag.stopPropagation();
      if (drag.dataTransfer) drag.dataTransfer.dropEffect = 'copy';
      awaiting = drag.type === 'drop';
      const {clientX:x, clientY:y} = drag;
      const rect = frame?.getBoundingClientRect();
      pending = null;
      if (frame && rect && origin && rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        const scale = rect.width / (frame.offsetWidth || rect.width);
        const key = String(++request.current);
        pending = {key,y,scale,rect};
        frame.contentWindow?.postMessage({type:'sniff:block-point', key, x:(x-rect.left)/scale, y:(y-rect.top)/scale},origin);
        if (awaiting) timer = window.setTimeout(() => {
          cancel();
          report('The preview did not respond. Use Insert position or refresh the page.');
        }, 1400);
        return;
      }
      const target = drag.target.closest<HTMLElement>('[data-editor-layer]');
      const box = (target ?? canvas).getBoundingClientRect();
      show({id:target?.dataset.editorLayer ?? '',top:box.top,left:box.left,width:box.width,height:box.height},y);
    };
    canvas.addEventListener('dragover', locate, options);
    canvas.addEventListener('drop', locate, options);
    canvas.addEventListener('dragleave', e => {
      if (!awaiting && (!(e.relatedTarget instanceof Node) || !canvas.contains(e.relatedTarget))) {
        pending = null;
        guide.hidden = true;
      }
    }, options);
  };
  return { start, end: () => session.current?.end() };
}
