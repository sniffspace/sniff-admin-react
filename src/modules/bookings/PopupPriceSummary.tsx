import { useState } from 'react';
import { BookingPriceSummary } from './BookingPriceSummary';
import type { CustomerPriceSummary } from './api';
import styles from './RefundBooking.module.css';

/* From this width the price summary sits beside the form; the same number is in RefundBooking.module.css. */
const WIDE = '(min-width: 1000px)';

/**
 * Says whether the window is wide enough for the price summary to sit beside the form.
 *
 * @returns True on a wide window, and where the browser cannot say.
 */
function wideWindow(): boolean {
  return typeof window.matchMedia === 'function' ? window.matchMedia(WIDE).matches : true;
}

/**
 * The price summary inside a money popup. The popup is for its amounts, so the summary never pushes them down
 * (owner, 22 Dec 2026): it is open beside the form on a wide window, folded under it on a small one, and the
 * admin's own choice after that.
 *
 * @param props - The booking's price summary as the server worked it out.
 * @returns The folding price summary.
 */
export function PopupPriceSummary({ panel }: { panel?: CustomerPriceSummary }) {
  const [shown, setShown] = useState(wideWindow);
  return (
    <details className={styles.priceSummary} open={shown}>
      {/* The press is handled here, so the open state stays the popup's own. */}
      <summary onClick={(e) => { e.preventDefault(); setShown((v) => !v); }}><h3>Price Summary</h3></summary>
      <BookingPriceSummary panel={panel} />
    </details>
  );
}
