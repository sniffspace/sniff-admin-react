import { ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { Step } from './layerPath';
import styles from './Layers.module.css';

type Props = {
  path: Step[]
  select: (id: string) => void
  reveal: (ids: string[]) => void
  drop?: { label: string; side: 'before' | 'after' | 'inside' } | null
};

/**
 * Shows where the current layer sits and opens its ancestors when the selection moves.
 *
 * @param props - Layer path, navigation actions and optional drop indicator.
 * @returns The selected layer path and current insertion position.
 */
export function LayerPath({ path, select, reveal, drop }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const last = useRef('');
  useLayoutEffect(() => {
    const ids = path.map(step => step.id);
    const next = JSON.stringify(ids);
    if (next === last.current) return;
    last.current = next;
    if (ids.length < 2) return;
    reveal(ids.slice(0, -1));
    const panel = host.current?.parentElement;
    if (!panel) return;
    requestAnimationFrame(() => {
      // A late reveal must not move the row underneath an open menu.
      if (!panel.isConnected || last.current !== next || panel.querySelector('button[aria-haspopup="menu"][aria-expanded="true"]')) return;
      const selected = [...panel.querySelectorAll<HTMLElement>('[data-layer-id]')].find(li => li.dataset.layerId === ids.at(-1));
      const row = selected?.firstElementChild;
      if (!row || !host.current) return;
      const top = host.current.getBoundingClientRect().bottom;
      const bottom = panel.getBoundingClientRect().bottom;
      const rect = row.getBoundingClientRect();
      if (rect.top < top) panel.scrollTop += rect.top - top - 4;
      else if (rect.bottom > bottom) panel.scrollTop += rect.bottom - bottom + 4;
    });
  }, [path, reveal]);
  return <div className={styles.location} ref={host}>
    {!drop && !path.length && <span>Select a layer to see its position</span>}
    {drop && <span role="status"  className={styles.destination}>
      {{ before: 'Above', inside: 'Inside', after: 'Below' }[drop.side]} {drop.label}
    </span>}
    {path.length > 0 && <ol aria-label="Selected layer path">
      {path.map(({ id, label }, index) => <li key={id}>
        {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
        {index === path.length - 1
          ? <span title={label} aria-current="location">{label}</span>
          : <button type="button" title={label} aria-label={'Select parent ' + label} onClick={() => select(id)}>{label}</button>}
      </li>)}
    </ol>}
  </div>;
}
