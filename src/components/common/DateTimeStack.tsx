import styles from './DateTimeStack.module.css';

/**
 * A formatted date and time ("02/09/2026, 10:00 am") stacked on two lines - the time muted - so a
 * list's date column stays narrow (ERP density, owner 26 Nov 2026). Text without a time stays as it is.
 */
export function DateTimeStack({ text }: { text: string }) {
  const at = text.lastIndexOf(', ');
  if (at < 0) return <>{text}</>;
  return (
    <span className={styles.stack}>
      <span>{text.slice(0, at)}</span>
      <span className={styles.time}>{text.slice(at + 2)}</span>
    </span>
  );
}
