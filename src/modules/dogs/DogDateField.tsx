import { Field } from '@/components/ui';
import { DatePicker } from '@/components/common/DatePicker';

interface Props {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  /** The first day that can be chosen ('YYYY-MM-DD'). */
  min?: string;
  /** The last day that can be chosen ('YYYY-MM-DD'). */
  max?: string;
  disabled?: boolean;
}

/**
 * A dog's date (birthdate, vaccination due date) in the admin's date picker: typed as dd/mm/yyyy or chosen from
 * the calendar, with the days the new system refuses greyed out (owner, 3 Dec 2026: every date field uses the
 * date picker, and a birthdate is never in the future).
 *
 * @param {Props} props - The label, the day ('YYYY-MM-DD' or null), its allowed range and its message.
 * @returns {JSX.Element} The labelled date picker with its hint and error.
 */
export function DogDateField({ label, value, onChange, error, hint, required, min, max, disabled }: Props) {
  return <Field label={label} error={error} hint={hint} required={required}>
    {({ id, describedBy, invalid }) => <DatePicker id={id} label={label} value={value || ''} min={min} max={max} disabled={disabled}
      describedBy={describedBy} invalid={invalid} onChange={(next) => onChange(next || null)} />}
  </Field>;
}
