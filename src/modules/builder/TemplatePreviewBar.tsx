import { Button } from '@/components/ui';
import styles from './DesignTools.module.css';

/** Confirms a template rendered on the live canvas before it enters the editable draft. */
export function TemplatePreviewBar({ name, insert, cancel }: { name: string; insert: () => void; cancel: () => void }) {
  return (
    <div className={styles.previewBar} role="group" aria-label="Template preview">
      <div>
        <strong>{name}</strong>
        <span role="status">Preview only. Insert this template to edit and save it.</span>
      </div>
      <Button variant="primary" onClick={insert}>
        Insert template
      </Button>
      <Button variant="ghost" onClick={cancel}>
        Cancel
      </Button>
    </div>
  );
}
