import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { CanvasPencil } from './CanvasPencil';
import { layerName } from '../app-pages/nativeDesign';
import { PictureBase } from './BuilderPictureField';
import type { Layer } from './layers';
import { PreviewPanels } from './PreviewPanels';
import { Sample } from './TemplatePreview';
import styles from './TemplatePreview.module.css';

interface Props {
  block: Layer;
  index: number;
  base?: string | null;
  selected?: string;
  select?: (id: string, childId?: string) => void;
  menu?: (id: string, x: number, y: number) => void;
  insert?: (id: string) => void;
  slots?: Record<string, string>;
  original?: (id: string) => ReactNode;
}

/**
 * Shows editable draft content when the visitor frame is unavailable.
 *
 * @param props - The block and any original section placed inside it.
 * @returns A preview with a keyboard-accessible edit target for every block.
 */
export function ContentBlock({ block, index, base, selected, select, menu, insert, slots, original }: Props) {
  const library = useContext(PictureBase);
  const edit = useRef<HTMLButtonElement>(null);
  const current = Boolean(select && selected === block.id);
  useEffect(() => {
    if (current) edit.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [current]);
  const container = Array.isArray(block.blocks);
  const name = layerName(block);
  const source = slots?.[block.id];
  return <div className={styles.offlineBlock} data-editor-layer={block.id} data-editor-kind={block.type}>
    <div className={styles.blockPart} onContextMenu={menu && (event => {
      event.preventDefault();
      event.stopPropagation();
      menu(block.id, event.clientX, event.clientY);
    })}>
      {container ? <strong>{name}</strong> : <div className={styles.paper}>
        <Sample node={block} depth={0} index={index} base={base ?? library} />
      </div>}
      {select && <button ref={edit} type="button" aria-current={current || undefined} title={'Edit ' + name} aria-label={'Edit ' + name} aria-haspopup="dialog" onClick={() => select(block.id)}>
        <span className={styles.editHandle}><CanvasPencil /></span>
      </button>}
      {insert && container && <button className={styles.addHandle} type="button" aria-label={'Add inside ' + name}
        title={'Add inside ' + name} aria-haspopup="dialog" onClick={() => insert(block.id)}>
        <Plus size={17} aria-hidden="true" />
      </button>}
    </div>
    {source && original?.(source)}
    {container && <PreviewPanels select={select} block={block} parts={block.blocks!.map((child, position) => <ContentBlock key={child.id} index={position} block={child}
      selected={selected} select={select} menu={menu} insert={insert} base={base} slots={slots} original={original} />)} />}
  </div>;
}
