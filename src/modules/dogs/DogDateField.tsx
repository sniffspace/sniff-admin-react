import { DateInput } from '@/components/common/DateInput';
import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { Field, inputClassName } from '@/components/ui';
import styles from './DogEdit.module.css';

interface Props {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  error?: string;
  required?: boolean;
  max?: string;
}

/** The browser's accessible calendar picker, with an explicit 44px open button. */
export function DogDateField({ label, value, onChange, error, required, max }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const open = () => {
    try { input.current?.showPicker(); }
    catch { input.current?.focus(); }
  };
  return <Field label={label} error={error} required={required}>
    {({ id, describedBy, invalid }) => <div className={styles.dateWrap}>
      <DateInput ref={input} id={id} className={inputClassName} value={value || ''} max={max}
        aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => onChange(event.target.value || null)} />
      <button type="button" className={styles.dateButton} aria-label={`Choose ${label.toLowerCase()}`} onClick={open}>
        <CalendarDays size={18} aria-hidden="true" />
      </button>
    </div>}
  </Field>;
}
