import { useId, useState } from 'react';
import { Star, StarHalf } from 'lucide-react';
import styles from './Reviews.module.css';

/** Whole and half stars, in the app's green (its ratings allow halves, e.g. 4.5). */
export function Stars({ value, showValue = true, size = 15 }: { value: number | null; showValue?: boolean; size?: number }) {
  if (value === null) return <span className="text-muted">No rating</span>;
  return (
    <span className={styles.stars} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const full = value >= n - 0.25;
        const half = !full && value >= n - 0.75;
        return (
          <span key={n} className={styles.star}>
            <Star size={size} aria-hidden="true" className={full ? styles.starOn : styles.starOff} />
            {half ? <StarHalf size={size} aria-hidden="true" className={`${styles.starOn} ${styles.starHalf}`} /> : null}
          </span>
        );
      })}
      {showValue ? <span className={styles.starValue}>{value.toFixed(1)}</span> : null}
    </span>
  );
}

/** Selects an existing whole or half-star rating using native keyboard-accessible radios. */
export function StarInput({ value, onChange, label = 'Stars', minimum = 1, compact = false }: { value: number; onChange: (v: number) => void; label?: string; minimum?: 0.5 | 1; compact?: boolean }) {
  const name = useId();
  const [hovered, setHovered] = useState<number | null>(null);
  const shown = hovered ?? value;
  return <fieldset aria-label={label} className={compact ? styles.filterStars : styles.starInput}>
    <legend>{label}</legend>
    <div className={styles.starPicker} onPointerLeave={() => setHovered(null)}>
      {[1, 2, 3, 4, 5].map(star => <div key={star} className={styles.editStar}>
        <Star size={compact ? 21 : 32} aria-hidden="true" className={shown >= star ? styles.starOn : styles.starOff} />
        {shown === star - 0.5 && <StarHalf size={compact ? 21 : 32} aria-hidden="true" className={styles.editHalf} />}
        {(star === 1 && minimum === 1 ? [1] : [star - 0.5, star]).map(step => <label key={step}
          className={styles.starHit} onPointerEnter={e => { if (e.pointerType === 'mouse') setHovered(step); }}>
          <input type="radio" name={name} value={step} aria-label={step === 1 ? '1 star' : step + ' stars'}
            checked={value === step} onChange={() => onChange(step)} />
        </label>)}
      </div>)}
      {compact && <span className={styles.filterValue} aria-hidden="true">{shown || 'Any'}</span>}
    </div>
    {compact && !value && <span className="visually-hidden">Any rating</span>}
  </fieldset>;
}
