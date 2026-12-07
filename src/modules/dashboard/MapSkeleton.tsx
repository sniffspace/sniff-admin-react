import { ContentSkeleton, SectionSkeleton } from '@/components/common/States';
import styles from './Dashboard.module.css';

/** Reserves the map, record panel and toolbar while the first filtered answer loads. */
export function MapSkeleton() {
  return <div role="status" aria-busy="true" className={styles.mapLoading}>
    <span className="visually-hidden">Loading map records…</span>
    <div className={styles.mapTools} aria-hidden="true"><SectionSkeleton /></div>
    <div className={styles.venueBody}>
      <div className={styles.mapFrame}><div className={styles.mapCanvas}><ContentSkeleton shape="map" /></div></div>
      <div className={styles.venueList}><SectionSkeleton /><ContentSkeleton shape="records" /></div>
    </div>
  </div>;
}
