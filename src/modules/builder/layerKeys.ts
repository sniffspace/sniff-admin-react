import type { KeyboardEvent } from 'react';

const name = '[data-layer-name]';

/**
 * Keeps the active layer aligned with the row reached by Tab or an arrow key.
 *
 * @param event - Focus arriving on a layer name.
 * @param select - Selects a layer without opening its settings.
 * @returns Nothing.
 */
export function focusLayer(event: KeyboardEvent<HTMLElement>, select: (id: string) => void) {
  const target = event.target;
  // Restoring focus after a dialog closes must preserve the newly pasted layer.
  if (event.key !== 'Tab' || !(target instanceof HTMLElement) || !target.matches(name)) return;
  const id = target.closest<HTMLElement>('[data-layer-id]')?.dataset.layerId;
  if (id) select(id);
}

/**
 * Navigates the visible hierarchy in either Layers panel, leaving inputs and switches alone.
 *
 * @param event - Key pressed on the layer name.
 * @param select - Changes selection on explicit keyboard navigation.
 * @returns Nothing. Tab and Enter retain their native button behaviour.
 */
export function navigateLayers(event: KeyboardEvent<HTMLElement>, select: (id:string) => void) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.matches(name)) return;
  const row = target.parentElement;
  const item = target.closest<HTMLElement>('[data-layer-id]');
  if (!row || !item) return;
  if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
    event.preventDefault();
    if (!event.repeat) row.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')?.click();
    return;
  }
  if (event.shiftKey || !['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Home','End','F2'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'F2') { if (!event.repeat) target.click(); return; }
  const toggle = row.querySelector<HTMLButtonElement>('button[aria-expanded]:not([aria-haspopup]):enabled');
  const open = toggle?.getAttribute('aria-expanded') === 'true';
  const focus = (button?:HTMLElement | null) => {
    const id = button?.closest<HTMLElement>('[data-layer-id]')?.dataset.layerId;
    if (button && id) { select(id); button.focus(); }
  };
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const right = event.key === 'ArrowRight';
    if (toggle && open !== right) { toggle.click(); return; }
    const adjacent = right ? item.querySelector<HTMLElement>('[data-layer-id]')
      : item.parentElement?.closest<HTMLElement>('[data-layer-id]');
    focus(adjacent?.querySelector<HTMLElement>(name));
    return;
  }
  const panel = target.closest('[data-layer-keys]');
  if (!panel) return;
  const visible = Array.from(panel.querySelectorAll<HTMLElement>(name));
  const index = visible.indexOf(target);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1
    : index + (event.key === 'ArrowDown' ? 1 : -1);
  focus(visible[next]);
}
