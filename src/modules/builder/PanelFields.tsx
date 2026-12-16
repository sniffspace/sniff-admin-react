import { useState } from 'react';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { makeLayer } from '../app-pages/nativeDesign';
import type { Layer } from './layers';
import styles from './Builder.module.css';

/**
 * Edits a tab or question together with its content. Older templates may have
 * more labels than children or vice versa, so keep both until explicitly edited.
 *
 * @param props - Selected layer and the editor's undoable change handler.
 * @returns The paired controls for each item.
 */
export function PanelFields({ layer, change }: { layer: Layer; change: (next: Layer) => void }) {
  const [removing, setRemoving] = useState<number | null>(null);
  const questions = layer.type === 'accordion';
  const limit = questions ? 50 : 12;
  const name = questions ? 'Question' : 'Tab name';
  const item = questions ? 'question' : 'tab';
  const children = layer.blocks ?? [];
  const existing = Array.isArray(layer.props?.labels) ? layer.props.labels : [];
  const count = Math.max(existing.length, children.length);
  const labels = Array.from({ length: count }, (_, i) => String(existing[i] ?? ''));
  const update = (next: string[], blocks: Layer[]) => change({ ...layer, props: { ...layer.props, labels: next }, blocks });
  const add = () => {
    if (count >= limit) return;
    const text = questions ? 'Add your answer here.' : 'Add the content for this tab.';
    update([...labels, (questions ? 'Question ' : 'Tab ') + (count + 1)], [
      ...children, { ...makeLayer('text'), props: { text } },
    ]);
  };
  return <div className={styles.form}>
    {labels.map((label, index) => {
      const child = children[index];
      return <fieldset className={styles.panelItem} key={child?.id ?? index}>
        <label>{name} {index + 1}
          <input value={label} maxLength={questions ? 300 : 80} onChange={e =>
            update(labels.map((entry, i) => i === index ? e.target.value : entry), children)} />
        </label>
        {child?.type === 'text' ? <label>{questions ? 'Answer' : 'Tab content'} {index + 1}
          <textarea rows={3} maxLength={5000} value={String(child.props?.text ?? '')}
            onChange={e => update(labels, children.map((node, i) => i === index
              ? { ...node, props: { ...node.props, text: e.target.value } } : node))} />
        </label> : child ? <span>Open the block in Layers to edit this content.</span>
          : index === children.length && <Button size="sm" onClick={() => update(labels, [...children, makeLayer('text')])}>
            {questions ? 'Add answer' : 'Add tab content'}
          </Button>}
        <Button size="sm" variant="ghost" onClick={() => setRemoving(index)}>Remove {item} {index + 1}</Button>
      </fieldset>;
    })}
    {children.length >= count && count < limit && <Button variant="secondary" onClick={add}>
      {questions ? 'Add question' : 'Add tab'}
    </Button>}
    {count >= limit && <span role="status">This block holds up to {limit} items. Add another block to continue.</span>}
    <ConfirmDialog open={removing !== null} title={'Remove this ' + item + '?'} message="Its label and content will be removed together."
      tone="danger" confirmLabel="Remove" onCancel={() => setRemoving(null)} onConfirm={() => {
        update(labels.filter((_, i) => i !== removing), children.filter((_, i) => i !== removing));
        setRemoving(null);
      }} />
  </div>;
}
