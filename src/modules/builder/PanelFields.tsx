import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { cloneLayers, layerName, makeLayer } from '../app-pages/nativeDesign';
import { blockDetail, blockIcon, blockName } from './blockIcons';
import type { Layer } from './layers';
import { ListItem } from './ListItem';
import { useOpenItem } from './useOpenItem';
import styles from './BlockFields.module.css';

interface Props {
  layer: Layer;
  change: (next: Layer) => void;
  titleChild?: string;
  /** Opens the settings of a block inside a tab or answer. */
  open?: (id: string) => void;
  /** Chooses a block to add beside the content of one tab or answer. */
  insert?: (id: string) => void;
}

/**
 * Edits a tab or question together with its content. Older templates may have
 * more labels than children or vice versa, so keep both until explicitly edited.
 *
 * @param props - Selected layer, the editor's undoable change handler, and the ways to the blocks inside.
 * @returns The paired controls for each item.
 */
export function PanelFields({ layer, change, open, insert, titleChild }: Props) {
  const [removing, setRemoving] = useState<number | null>(null);
  const questions = layer.type === 'accordion';
  const limit = questions ? 50 : 12;
  const item = questions ? 'question' : 'tab';
  const children = layer.blocks ?? [];
  const existing = Array.isArray(layer.props?.labels) ? layer.props.labels : [];
  const count = Math.max(existing.length, children.length);
  const items = useOpenItem(count, children.findIndex(child => child.id === titleChild));
  const labels = Array.from({ length: count }, (_, i) => String(existing[i] ?? ''));
  const update = (next: string[], blocks: Layer[]) => change({ ...layer, props: { ...layer.props, labels: next }, blocks });
  const add = () => {
    if (count >= limit) return;
    const text = questions ? 'Add your answer here.' : 'Add the content for this tab.';
    update([...labels, (questions ? 'Question ' : 'Tab ') + (count + 1)], [
      ...children, { ...makeLayer('text'), props: { text } },
    ]);
    items.show(count);
  };
  /**
   * Swaps two neighbours, each label with its own content.
   *
   * @param from - The item's position.
   * @param by - One place up or down.
   */
  const move = (from: number, by: -1 | 1) => {
    const swap = <T,>(list: T[]) => list.map((entry, i) => i === from ? list[from + by]! : i === from + by ? list[from]! : entry);
    update(swap(labels), swap(children));
    items.moved(from, by);
  };
  /**
   * Puts a copy right after the item. The copied blocks get identifiers of their own.
   *
   * @param at - The item's position.
   */
  const copy = (at: number) => {
    update(
      [...labels.slice(0, at + 1), labels[at]!, ...labels.slice(at + 1)],
      [...children.slice(0, at + 1), ...cloneLayers(children.slice(at, at + 1)), ...children.slice(at + 1)],
    );
    items.show(at + 1);
  };
  // A label whose content is missing cannot change places until it has some: the two would come apart.
  const paired = children.length === count;
  return <div className={styles.form}>
    {labels.map((label, index) => {
      const child = children[index];
      return <ListItem key={child?.id ?? index} title={(questions ? 'Question ' : 'Tab ') + (index + 1)} words={label} name={item + ' ' + (index + 1)}
        open={items.open === index} toggle={() => items.toggle(index)}
        first={!paired || index === 0} last={!paired || index === count - 1} full={!paired || count >= limit}
        move={by => move(index, by)} copy={() => copy(index)} remove={() => setRemoving(index)}>
        <label className={styles.field}>{questions ? 'Question' : 'Name'}
          <input data-initial-focus={titleChild && child?.id === titleChild ? '' : undefined} value={label} maxLength={questions ? 300 : 80} onChange={e =>
            update(labels.map((entry, i) => i === index ? e.target.value : entry), children)} />
        </label>
        {child?.type === 'text' ? <label className={styles.field}>{questions ? 'Answer' : 'Content'}
          <textarea rows={3} maxLength={5000} value={String(child.props?.text ?? '')}
            onChange={e => update(labels, children.map((node, i) => i === index
              ? { ...node, props: { ...node.props, text: e.target.value } } : node))} />
        </label> : child ? <InsideBlocks of={child} open={open} />
          : index === children.length && <Button size="sm" onClick={() => update(labels, [...children, makeLayer('text')])}>
            {questions ? 'Add answer' : 'Add tab content'}
          </Button>}
        {child && insert && <Button size="sm" icon={<Plus size={15} aria-hidden="true" />} onClick={() => insert(child.id)}>
          Add block to this {questions ? 'answer' : 'tab'}
        </Button>}
      </ListItem>;
    })}
    {children.length >= count && count < limit && <Button size="sm" variant="secondary" icon={<Plus size={15} />} onClick={add}>
      {questions ? 'Add question' : 'Add tab'}
    </Button>}
    {count >= limit && <p role="status">This block holds up to {limit} items. Add another block to continue.</p>}
    <ConfirmDialog open={removing !== null} title={'Remove this ' + item + '?'} message="Its label and content will be removed together."
      tone="danger" confirmLabel="Remove" onCancel={() => setRemoving(null)} onConfirm={() => {
        update(labels.filter((_, i) => i !== removing), children.filter((_, i) => i !== removing));
        if (removing !== null) items.removed(removing);
        setRemoving(null);
      }} />
  </div>;
}

/**
 * Lists the blocks a tab or answer is made of, each a way into its own settings.
 *
 * @param props - The content, which is one block or a box of several, and what opening one does.
 * @returns The blocks in reading order.
 */
function InsideBlocks({ of, open }: { of: Layer; open?: (id: string) => void }) {
  const blocks = of.type === 'box' && of.blocks?.length ? of.blocks : [of];
  return <ul className={styles.inside}>{blocks.map(block => {
    const kind = blockName(block.type);
    const own = blockDetail(kind, layerName(block));
    const Icon = blockIcon(block.type);
    return <li key={block.id}><button type="button" disabled={!open} aria-label={'Edit ' + kind + (own ? ': ' + own : '')} onClick={() => open?.(block.id)}>
      <Icon size={16} aria-hidden="true" /><span>{kind}{own && <small>{own}</small>}</span><ChevronRight size={15} aria-hidden="true" />
    </button></li>;
  })}</ul>;
}
