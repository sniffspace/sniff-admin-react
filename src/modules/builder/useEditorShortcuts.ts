import { useCallback, useEffect } from 'react';

export interface LayerCommands {
  copy: (id?: string) => void;
  cut: (id?: string) => void;
  paste: (id?: string) => void;
  duplicate: (id?: string) => void;
  remove: (id?: string) => void;
}
interface Commands {
  disabled: boolean;
  save: () => void;
  undo: () => void;
  redo: () => void;
  layer?: LayerCommands;
}

const TYPING = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]';
const layerKeys: Record<string, keyof LayerCommands> = { c: 'copy', x: 'cut', v: 'paste', d: 'duplicate', delete: 'remove' };

/**
 * Finds whether a dialog or menu owns the keyboard. The settings panel stays beside the page, so it
 * gives way unless one of its own controls has the focus.
 */
function dialogOwnsKeys(target: EventTarget | null, documentCommand = false) {
  const open = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"]')];
  return open.some(dialog => !dialog.hasAttribute('data-layer-settings')
    || (!documentCommand && target instanceof Node && target !== dialog && dialog.contains(target)));
}

/**
 * Gives both editors the same shortcuts without taking over text editing or a dialog.
 *
 * @param commands - Actions for the active document, its current read-only state and, for a block page, the chosen layer.
 * @returns A function that runs a shortcut pressed inside the page canvas, which has its own document.
 */
export function useEditorShortcuts({ disabled, save, undo, redo, layer }: Commands) {
  const run = useCallback((key: string, shift: boolean, id?: string) => {
    if (disabled) return;
    if (shift && key !== 'z') return;
    const command = Object.hasOwn(layerKeys, key) ? layerKeys[key] : undefined;
    if (key === 's') save();
    else if (key === 'y' || (key === 'z' && shift)) redo();
    else if (key === 'z') undo();
    else if (command) layer?.[command](id);
  }, [disabled, save, undo, redo, layer]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      const key = event.key.toLowerCase();
      const control = event.ctrlKey || event.metaKey;
      const forLayer = Object.hasOwn(layerKeys, key);
      if (control === (key === 'delete') || !(forLayer ? layer : ['z', 'y', 's'].includes(key)) || (event.shiftKey && key !== 'z')) return;
      const target = event.target;
      if (disabled || (key !== 's' && target instanceof Element && target.closest(TYPING))) return;
      if (forLayer && target instanceof Element && target.closest('[data-layer-id]') && !target.matches('[data-layer-name]')) return;
      // Layer keys act on the page, so a focused toolbar or site control keeps its own keys.
      if (forLayer && target instanceof Element && target !== document.body && !target.closest('[data-layer-keys]') && !target.hasAttribute('data-layer-settings')) return;
      // Words chosen with the mouse are what the person means to copy.
      if ((key === 'c' || key === 'x') && window.getSelection()?.toString()) return;
      if (dialogOwnsKeys(target, !forLayer)) return;
      event.preventDefault();
      const id = target instanceof Element ? target.closest<HTMLElement>('[data-layer-id]')?.dataset.layerId : undefined;
      if (!event.repeat) run(key, event.shiftKey, id);
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [disabled, layer, run]);
  return useCallback((key: string, shift: boolean, id?: string) => { if (!dialogOwnsKeys(null)) run(key, shift, id); }, [run]);
}
