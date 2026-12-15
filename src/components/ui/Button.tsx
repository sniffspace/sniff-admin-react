import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router';
import { Loader2 } from 'lucide-react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerQuiet' | 'security';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface BaseProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconRight?: ReactNode;
  /** Shows a spinner and blocks clicks; the label stays so the width does not jump. */
  loading?: boolean;
  fullWidth?: boolean;
}

export type ButtonProps = BaseProps & ButtonHTMLAttributes<HTMLButtonElement>;

export function buttonClassName({
  variant = 'secondary',
  size = 'md',
  fullWidth = false,
  className = '',
}: BaseProps & { className?: string }): string {
  return [styles.button, styles[variant], styles[size], fullWidth ? styles.fullWidth : '', className]
    .filter(Boolean)
    .join(' ');
}

/**
 * The one button. Save/submit buttons are ALWAYS enabled (team decision
 * CHANGE-268) - never gate one on "form unchanged"; show the validation
 * message instead.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, icon, iconRight, loading = false, fullWidth, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={buttonClassName({ variant, size, fullWidth, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      /* An icon-only button shows its label on hover too, not just to a screen reader. */
      title={!children && rest['aria-label'] ? rest['aria-label'] : undefined}
      {...rest}
    >
      {loading ? <Loader2 size={16} className={styles.spin} aria-hidden="true" /> : icon}
      {children ? <span>{children}</span> : null}
      {iconRight}
    </button>
  );
});

export interface LinkButtonProps extends BaseProps {
  to: string;
  children?: ReactNode;
  className?: string;
  'aria-label'?: string;
}

export function LinkButton({ to, icon, iconRight, children, ...rest }: LinkButtonProps) {
  return (
    <Link to={to} className={buttonClassName(rest)} aria-label={rest['aria-label']}>
      {icon}
      {children ? <span>{children}</span> : null}
      {iconRight}
    </Link>
  );
}
