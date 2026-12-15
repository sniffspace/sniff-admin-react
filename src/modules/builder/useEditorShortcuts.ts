import { useCallback, useEffect } from 'react';

export interface LayerCommands {
  copy: () => void;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  remove: () => void;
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
function dialogOwnsKeys(target: EventTarget | null) {
  const open = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"]')];
  return open.some(dialog => !dialog.hasAttribute('data-layer-settings')
    || (target instanceof Node && target !== dialog && dialog.contains(target)));
}

/**
 * Gives both editors the same shortcuts without taking over text editing or a dialog.
 *
 * @param commands - Actions for the active document, its current read-only state and, for a block page, the chosen layer.
 * @returns A function that runs a shortcut pressed inside the page canvas, which has its own document.
 */
export function useEditorShortcuts({ disabled, save, undo, redo, layer }: Commands) {
  const run = useCallback((key: string, shift: boolean) => {
    if (disabled) return;
    const command = layerKeys[key];
    if (key === 's') save();
    else if (key === 'y' || (key === 'z' && shift)) redo();
    else if (key === 'z') undo();
    else if (command) layer?.[command]();
  }, [disabled, save, undo, redo, layer]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      const key = event.key.toLowerCase();
      const control = event.ctrlKey || event.metaKey;
      const forLayer = key in layerKeys;
      if (control === (key === 'delete') || !(forLayer ? layer : ['z', 'y', 's'].includes(key)) || (event.shiftKey && key !== 'z')) return;
      const target = event.target;
      if (target instanceof Element && target.closest(TYPING)) return;
      // Layer keys act on the page, so a focused toolbar or site control keeps its own keys.
      if (forLayer && target instanceof Element && target !== document.body && !target.closest('[data-layer-keys]') && !target.hasAttribute('data-layer-settings')) return;
      // Words chosen with the mouse are what the person means to copy.
      if ((key === 'c' || key === 'x') && window.getSelection()?.toString()) return;
      if (dialogOwnsKeys(target)) return;
      event.preventDefault();
      if (!event.repeat) run(key, event.shiftKey);
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [layer, run]);
  return useCallback((key: string, shift: boolean) => { if (!dialogOwnsKeys(null)) run(key, shift); }, [run]);
}
