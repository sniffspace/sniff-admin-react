import type { CSSProperties } from 'react';

/* One look for every chart on the dashboard: a quiet grid, small axis words and a tooltip that
   reads as one of the page's own cards rather than the chart library's default box. */

/** The floating card a chart shows for the column or point under the pointer. */
export const tooltipCard: CSSProperties = {
  padding: '8px 12px',
  border: '1px solid var(--color-border-subtle)',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-bg-surface)',
  boxShadow: 'var(--shadow-md)',
  fontSize: 12,
  lineHeight: 1.5,
};

/** The tooltip's heading (the month or the column's name). */
export const tooltipLabel: CSSProperties = { marginBottom: 2, color: 'var(--color-text-heading)', fontWeight: 600 };

/** A tooltip's value line: text ink, never the series colour. */
export const tooltipItem: CSSProperties = { padding: 0, color: 'var(--color-text-secondary)' };

/** Axis words: small, in the secondary text ink. */
export const axisTick = { fill: 'var(--color-text-secondary)', fontSize: 11 } as const;

/** The horizontal guide lines: solid and faint, so the marks stay the subject. */
export const grid = { vertical: false, stroke: 'var(--color-border-subtle)' } as const;

/** The tint behind the column under the pointer. */
export const hoverBand = { fill: 'var(--color-bg-hover)' } as const;

/** The vertical line under the pointer on a line or area chart. */
export const crosshair = { stroke: 'var(--color-border)', strokeWidth: 1 } as const;

/**
 * Money on an axis: whole dollars, because an axis is read at a glance and the cents only crowd it.
 * The exact amount stays in the tooltip and in the figures beside the chart.
 *
 * @param cents - The amount in cents.
 * @returns The amount in whole dollars, e.g. "$14,000".
 */
export const axisMoney = (cents: number): string => '$' + Math.round(cents / 100).toLocaleString('en-AU');
