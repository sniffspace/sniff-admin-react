import { useState } from 'react';
import { StarInput } from '@/modules/reviews/Stars';
import type { NumberRange } from '@/types';
import styles from './FilterPanel.module.css';

export function ReviewStars({ label, range, onChange }: { label: string; range: NumberRange; onChange: (value: NumberRange | undefined) => void }) {
  const [expanded, setExpanded] = useState(false);
  const between = expanded || range.min !== range.max;
  const selectExact = (rating: number) => onChange({ min: rating, max: rating });
  const toggle = () => {
    if (between) {
      setExpanded(false);
      const rating = range.min ?? range.max;
      if (rating !== undefined) selectExact(rating);
    } else setExpanded(true);
  };
  return <div className={styles.starControl}>
    {between ? <>
      <StarInput compact label="Minimum stars" value={range.min ?? 0} onChange={min => onChange({ min, max: range.max == null ? undefined : Math.max(min, range.max) })} />
      <StarInput compact label="Maximum stars" value={range.max ?? 0} onChange={max => onChange({ max, min: range.min == null ? undefined : Math.min(max, range.min) })} />
    </> : <StarInput compact label={label} value={range.min ?? 0} onChange={selectExact} />}
    <button type="button" className={styles.rangeMode} aria-expanded={between} aria-label={between ? 'Use exact rating' : 'Set a range'} onClick={toggle}>{between ? 'Exact' : 'Range'}</button>
  </div>;
}

export function MinimumRating({ label, value, onChange }: { label: string; value: string; onChange: (value: string | undefined) => void }) {
  return <div className={styles.starControl}>
    <StarInput compact label={label} value={Number(value) || 0} minimum={0.5} onChange={n => onChange(String(n))} />

  </div>;
}
