import { SectionSkeleton } from '@/components/common/States';
import styles from './Builder.module.css';

/**
 * Covers a picture in its reserved frame until it loads or reports a problem.
 *
 * @param props - Accessible name for the pending preview.
 * @returns A picture placeholder without visible loading copy.
 */
export function PictureLoading({label}:{label:string}) {
  return <span className={styles.pictureLoading} role="status" aria-label={label} aria-busy="true" />;
}

/**
 * Keeps the editor panel in place while its controls or list are loading.
 *
 * @param props - The loading announcement and whether the panel contains a collection.
 * @returns One status for assistive technology and the corresponding layout placeholder.
 */
export function BuilderLoading({label,collection=false}:{label:string;collection?:boolean}) {
  return <div role="status" aria-label={label} aria-busy="true" className={styles.pending}>
    <SectionSkeleton />
    {collection && <><SectionSkeleton /><SectionSkeleton /></>}
  </div>;
}
