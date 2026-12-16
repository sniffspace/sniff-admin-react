import { LayoutGrid, Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from './DesignTools.module.css';

/**
 * Pairs navigation with an editing shortcut, even when a field has no visible marker.
 *
 * @param props - Sidebar tabs, available canvas interactions and the current selection.
 * @returns A responsive bar with a single set of panel controls.
 */
export function CanvasBar({ children, inline, edit, label, part, separate = false }: {
  part?: 'header' | 'footer'; children: ReactNode; inline: boolean; edit?: () => void; label: string; separate?: boolean;
}) {
  return <div className={styles.canvasBar} data-separate={separate}>
    {children}
    <div className={styles.canvasInfo}>
      <LayoutGrid size={17} aria-hidden="true" />
      <strong>{part === 'header' ? 'Header canvas' : part === 'footer' ? 'Footer canvas' : 'Page canvas'}</strong>
      <span>{part ? 'Select a logo, link or section to edit' : inline ? 'Click to edit · Double-click text to type' : 'Choose a part to edit it'}</span>
      {edit && <button type="button" onClick={edit} aria-haspopup="dialog">
        <Pencil size={15} aria-hidden="true" />{label}
      </button>}
    </div>
  </div>;
}
