import { ChevronsDownUp, ChevronsUpDown, Layers } from 'lucide-react';
import styles from './DesignTools.module.css';

/** Places tree navigation beside the title in both page editors. */
export function LayerTreeHeader({ collapse, expand }: { collapse: () => void; expand: () => void }) {
  return (
    <div className={styles.treeHeading}>
      <h2>
        <Layers size={16} aria-hidden="true" />
        Layers
      </h2>
      <div role="group" aria-label="Layer display">
        <button type="button" aria-label="Collapse all layers" title="Collapse all" onClick={collapse}>
          <ChevronsDownUp size={15} aria-hidden="true" />
          <span>Collapse</span>
        </button>
        <button type="button" aria-label="Expand all layers" title="Expand all" onClick={expand}>
          <ChevronsUpDown size={15} aria-hidden="true" />
          <span>Expand</span>
        </button>
      </div>
    </div>
  );
}
