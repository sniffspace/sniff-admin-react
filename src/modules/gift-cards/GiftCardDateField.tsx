import { DatePicker } from '@/components/common/DatePicker';
import { Field } from '@/components/ui';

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

/**
 * A gift card, coupon or media date in the admin's date picker: typed as dd/mm/yyyy or chosen from the
 * calendar, with the days outside its range greyed out (owner, 3 Dec 2026: every date field uses it).
 *
 * @param {Props} props - The label, the day ('YYYY-MM-DD' or ''), its allowed range and its message.
 * @returns {JSX.Element} The labelled date picker with its hint and error.
 */
export function GiftCardDateField({ label, value, onChange, min, max, error, hint, required, disabled }: Props) {
  return <Field label={label} error={error} hint={hint} required={required}>
    {({ id, describedBy, invalid }) => <DatePicker id={id} label={label} value={value} min={min} max={max} disabled={disabled}
      clearable={!required} describedBy={describedBy} invalid={invalid} onChange={onChange} />}
  </Field>;
}
