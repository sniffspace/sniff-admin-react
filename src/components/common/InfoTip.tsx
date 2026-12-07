import { Info } from 'lucide-react';
import { HoverCard } from './HoverCard';
import styles from './InfoTip.module.css';

export interface InfoTipProps {
  /** What the icon explains. Shown on hover, on keyboard focus and on a tap. */
  text: string;
  /** What the icon itself is called, for a screen reader (e.g. "About this refund"). */
  label: string;
  className?: string;
}

/**
 * A small information icon that shows its text on hover, and on keyboard focus for
 * anyone not using a mouse. The text is tied to the icon with aria-describedby, so
 * it is never hover-only knowledge, and Escape closes it.
 *
 * It uses the admin's one hover card, which is drawn over the page and measured
 * against the window, so the text can never be clipped by a scrolling panel or
 * run off the side of a small screen (owner, 4 Dec 2026).
 *
 * @param {InfoTipProps} props - The text, what the icon is called and any extra class.
 * @returns {JSX.Element | null} The icon, or nothing when there is no text.
 */
export function InfoTip({ text, label, className }: InfoTipProps) {
  if (!text.trim()) return null;
  return (
    <HoverCard as="button" label={label} className={className} cardClassName={styles.tip} content={text}>
      <Info size={15} aria-hidden="true" />
    </HoverCard>
  );
}
