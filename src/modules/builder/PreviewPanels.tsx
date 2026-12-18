import { useId, useState, type ReactNode } from 'react';
import type { Layer } from './layers';
import styles from './TemplatePreview.module.css';

/**
 * Lets an editor try local controls even when the visitor frame is unavailable.
 *
 * @param props - The draft layer and its editable child views.
 * @returns One group of preview controls or the unmodified child content.
 */
export function PreviewPanels({ block, parts }: { block: Layer; parts: ReactNode[] }) {
  const group = useId();
  const [selected, setSelected] = useState('');
  const { type, props, blocks } = block;
  if (!blocks?.length) return null;
  const at = Math.max(0, blocks.findIndex(child => child.id === selected));
  const labels = Array.isArray(props?.labels) ? props.labels : [];
  const expanded = Boolean(selected);
  if (type === 'show_more') return <>
    <div id={group} hidden={!expanded}>{parts}</div>
    <button type="button" className={styles.panelButton} aria-expanded={expanded} aria-controls={group}
      onClick={() => setSelected(expanded ? '' : block.id)}>
      {String(expanded ? props?.less_label || 'Show less' : props?.label || 'Show more')}
    </button>
  </>;
  if (type === 'accordion') return <div className={styles.panelGroup}>
    {blocks.map((child, index) => {
      const open = selected === child.id;
      const id = group + '-' + index;
      return <div key={child.id}>
        <button type="button" className={styles.panelButton} aria-controls={id} aria-expanded={open}
          onClick={() => setSelected(open ? '' : child.id)}>
          {String(labels[index] || 'Question ' + (index + 1))}
          <span aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
        <div id={id} hidden={!open}>{parts[index]}</div>
      </div>;
    })}
  </div>;
  if (type === 'tabs') return <>
    <div className={styles.panelChoices}>{blocks.map((child, index) =>
      <button type="button" key={child.id} className={styles.panelButton} aria-pressed={at === index}
        aria-controls={group} onClick={() => setSelected(child.id)}>{String(labels[index] || 'Tab ' + (index + 1))}</button>)}
    </div>
    <div id={group}>{parts[at]}</div>
  </>;
  if (type === 'carousel') return <>
    <div id={group}>{parts[at]}</div>
    <div className={styles.panelChoices}>
      <button type="button" className={styles.panelButton} disabled={!at} aria-controls={group}
        onClick={() => setSelected(blocks[at - 1]!.id)}>Previous slide</button>
      <span role="status">{at + 1} of {parts.length}</span>
      <button type="button" className={styles.panelButton} disabled={at === parts.length - 1} aria-controls={group}
        onClick={() => setSelected(blocks[at + 1]!.id)}>Next slide</button>
    </div>
  </>;
  return <>{parts}</>;
}
