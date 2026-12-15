import { useEffect } from 'react';

interface Commands {
  disabled: boolean;
  save: () => void;
  undo: () => void;
  redo: () => void;
}

/**
 * Gives both editors the same shortcuts without taking over text editing or a dialog.
 *
 * @param commands - Actions for the active document and its current read-only state.
 * @returns Nothing. The subscription ends when the editor closes.
 */
export function useEditorShortcuts({ disabled, save, undo, redo }: Commands) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (!['z', 'y', 's'].includes(key) || (event.shiftKey && key !== 'z')) return;
      if (event.target instanceof Element &&
        event.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]')) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')) return;
      event.preventDefault();
      if (disabled || event.repeat) return;
      if (key === 's') save();
      else if (key === 'y' || event.shiftKey) redo();
      else undo();
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [disabled, save, undo, redo]);
}
