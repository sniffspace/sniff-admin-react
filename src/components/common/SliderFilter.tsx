import { useEffect, useState } from 'react';
import type { NumberRange } from '@/types';
import { inputClassName } from '@/components/ui';
import styles from './FilterPanel.module.css';

type Props = {
  label: string;
  range: NumberRange;
  floor: number;
  ceiling: number;
  limit: number;
  step: number;
  onChange: (value: NumberRange | undefined) => void;
};

export function SliderFilter({ label, range, floor, ceiling, limit, step, onChange }: Props) {
  const top = Math.max(ceiling, range.min ?? floor, range.max ?? floor);
  const [draft, setDraft] = useState({ min: String(range.min ?? ''), max: String(range.max ?? '') });
  useEffect(() => {
    setDraft({ min: String(range.min ?? ''), max: String(range.max ?? '') });
  }, [range.min, range.max]);
  const lower = draft.min === '' ? floor : Number(draft.min);
  const upper = draft.max === '' ? top : Number(draft.max);
  const invalid = lower < floor || upper > limit || (draft.max !== '' && lower > upper) || lower > limit || upper < floor;
  const commit = () => {
    if (invalid) return;
    const next = { min: draft.min === '' ? undefined : lower, max: draft.max === '' ? undefined : upper };
    if (next.min !== range.min || next.max !== range.max) onChange(next.min == null && next.max == null ? undefined : next);
  };
  const describe = (v: number) => '$' + v;
  return <fieldset className={styles.control}><legend>{label}</legend>
    <div className={styles.sliderTrack}>
      <span className={styles.sliderFill} style={{left: (Math.min(lower, top) - floor) / (top - floor) * 100 + '%', right: (top - Math.min(upper,top)) / (top-floor) * 100 + '%'}} />
      {(['min', 'max'] as const).map(side => <input key={side} type="range" min={floor} max={top} step={step}
        value={side === 'min' ? Math.min(lower, top) : Math.min(upper, top)} aria-label={label + (side === 'min' ? ' lower limit' : ' upper limit')}
        aria-valuetext={side === 'max' && !draft.max ? 'Any maximum' : describe(side === 'min' ? lower : upper)}
        onChange={e => { const n = Number(e.target.value);
          setDraft({ ...draft, [side]: side === 'min' ? (n === floor ? '' : String(Math.min(n,upper))) : n === top ? '' : String(Math.max(n,lower)) }); }}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />)}
    </div>
    <div className={styles.sliderNumbers}>{(['min','max'] as const).map((side,i) => <label key={side} className={styles.sliderNumber}>
      <span>{i ? 'Maximum' : 'Minimum'}</span><input type="number" inputMode="decimal" className={inputClassName} min={floor} max={limit} step="0.01"
        aria-label={label + (i ? ' maximum' : ' minimum')} placeholder={i ? 'Any' : String(floor)} value={draft[side]}
        onChange={e => setDraft({...draft,[side]:e.target.value})} onBlur={commit} onKeyDown={e => { if(e.key === 'Enter'){ e.preventDefault(); commit(); } }} />
    </label>)}</div>
    {invalid && <small role="alert">Choose a minimum from {describe(floor)} to {describe(limit)} and a maximum at least as high.</small>}
  </fieldset>;
}
