import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui';
import styles from './DesignTools.module.css';

/**
 * Confirms a template rendered on the live canvas before it enters the editable draft. The bar floats
 * over the end of the page, so the page keeps its size, and it takes the keyboard when it opens.
 *
 * @param props - The template's name, and what inserting and cancelling call.
 * @returns The bar. It must be the last part of the canvas.
 */
export function TemplatePreviewBar({ name, insert, cancel }: { name: string; insert: () => void; cancel: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  // The library that opened it has just closed, so the keyboard would otherwise start from the top of the page.
  useEffect(() => first.current?.focus({ preventScroll: true }), []);
  return (
    <div className={styles.previewDock}>
      <div className={styles.previewBar} role="group" aria-label="Template preview">
        <div>
          <strong>{name}</strong>
          <span role="status">Preview only. Insert this template to edit and save it.</span>
        </div>
        <Button ref={first} variant="primary" onClick={insert}>
          Insert template
        </Button>
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
