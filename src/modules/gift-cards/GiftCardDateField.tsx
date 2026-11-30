import { DateInput } from '@/components/common/DateInput';
import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { Field, inputClassName } from '@/components/ui';
import styles from './GiftCards.module.css';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
}

export function GiftCardDateField({ label, value, onChange, min, max, error, hint, required, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const open = () => {
    if (disabled) return;
    try { input.current?.showPicker(); }
    catch { input.current?.focus(); }
  };
  return <Field label={label} error={error} hint={hint} required={required}>
    {({ id, describedBy, invalid }) => <div className={styles.dateWrap}>
      <DateInput ref={input} id={id} className={inputClassName} value={value} min={min} max={max} disabled={disabled}
        aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => onChange(event.target.value)} />
      <button type="button" className={styles.dateButton} aria-label={`Choose ${label.toLowerCase()}`} disabled={disabled} onClick={open}>
        <CalendarDays size={18} aria-hidden="true" />
      </button>
    </div>}
  </Field>;
}
