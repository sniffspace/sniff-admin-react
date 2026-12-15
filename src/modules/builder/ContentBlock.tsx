import { useContext, type ReactNode } from 'react';
import { layerName } from '../app-pages/nativeDesign';
import { PictureBase } from './BuilderPictureField';
import type { Layer } from './layers';
import { Sample } from './TemplatePreview';
import styles from './TemplatePreview.module.css';

interface Props {
  block: Layer;
  index: number;
  base?: string | null;
  select?: (id: string) => void;
  slots?: Record<string, string>;
  original?: (id: string) => ReactNode;
}

/**
 * Shows editable draft content when the visitor frame is unavailable.
 *
 * @param props - The block and any original section placed inside it.
 * @returns A preview with a keyboard-accessible edit target for every block.
 */
export function ContentBlock({ block, index, base, select, slots, original }: Props) {
  const library = useContext(PictureBase);
  const container = Array.isArray(block.blocks);
  const name = layerName(block);
  const source = slots?.[block.id];
  return <div className={styles.offlineBlock}>
    <div className={styles.blockPart}>
      {container ? <strong>{name}</strong> : <div className={styles.paper}>
        <Sample node={block} depth={0} index={index} base={base ?? library} />
      </div>}
      {select && <button type="button" aria-label={'Edit ' + name} aria-haspopup="dialog" onClick={() => select(block.id)} />}
    </div>
    {source && original?.(source)}
    {block.blocks?.map((child, position) => <ContentBlock key={child.id} index={position} block={child}
      select={select} base={base} slots={slots} original={original} />)}
  </div>;
}
