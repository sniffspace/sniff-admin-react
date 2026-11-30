import type { ComponentPropsWithRef } from 'react';
import { formatDay } from '@/lib/format';
import styles from './DateInput.module.css';

type Props = Omit<ComponentPropsWithRef<'input'>, 'type' | 'value'> & { value: string };

/** Displays the admin date format and keeps the native date control for keyboard and picker input. */
export function DateInput({ value, ...input }: Props) {
  return <span className={styles.field}>
    <input {...input} type="date" value={value} />
    <span aria-hidden="true" className={styles.display}>{value ? formatDay(value) : 'dd/mm/yyyy'}</span>
  </span>;
}
