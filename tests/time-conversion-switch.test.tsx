import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Timestamp } from '@/components/common/Timestamp';
import { timeConversionEnabled } from '@/lib/features';

/* The "Time conversion" card is switched off for now and comes back with one build setting (owner, 22 Dec 2026). */
afterEach(() => vi.unstubAllEnvs());

/**
 * Draws one date the way every screen does.
 *
 * @returns {HTMLElement} The container holding the date.
 */
const draw = () => render(<QueryClientProvider client={new QueryClient()}><Timestamp value="2026-10-02T10:15:00.000Z" /></QueryClientProvider>).container;

describe('Time conversion switch', () => {
  it('is off unless the build asks for it', () => {
    for (const value of [undefined, null, '', ' ', 'false', '0', 'off', 'no', 'maybe']) expect(timeConversionEnabled(value), String(value)).toBe(false);
    for (const value of ['true', 'TRUE', ' true ', '1', 'on', 'yes']) expect(timeConversionEnabled(value), value).toBe(true);
  });

  it('off: a date is plain text with its machine time, and nothing to press', () => {
    const container = draw();
    const time = container.querySelector('time')!;
    expect(time).toHaveAttribute('datetime', '2026-10-02T10:15:00.000Z');
    expect(time.textContent).not.toBe('');
    expect(container.querySelector('button')).toBeNull();
    expect(time.closest('[tabindex]')).toBeNull();
  });

  it('on (VITE_TIME_CONVERSION=true): the date opens the card as before', () => {
    vi.stubEnv('VITE_TIME_CONVERSION', 'true');
    const container = draw();
    expect(container.querySelector('time')!.closest('button')).not.toBeNull();
  });
});
