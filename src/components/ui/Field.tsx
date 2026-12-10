import { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './Field.module.css';

export interface FieldProps {
  /** The words of the label; may carry a visually hidden part for screen readers. */
  label: ReactNode;
  /** The control; receives the generated id via the render prop. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
  hint?: string;
  error?: string;
  required?: boolean;
  fullWidth?: boolean;
  className?: string;
}

/**
 * Label + control + hint + error, wired for assistive tech: the label points
 * at the control, the hint and the error are announced through
 * aria-describedby, and an error marks the control invalid.
 */
export function Field({ label, children, hint, error, required, fullWidth, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={[styles.field, fullWidth ? styles.fullWidth : '', className ?? ''].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required ? (
          <span className={styles.required} aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const inputClassName = styles.input;
export const selectClassName = styles.select;
export const textareaClassName = styles.textarea;
