import { formatMoney } from '@/lib/format';
import type { CustomerPriceSummary } from './api';
import styles from './Bookings.module.css';

export function MoneyLine({ label, cents, sign, strong, note }: { label: string; cents: number; sign?: '-' | '+'; strong?: boolean; note?: string }) {
  return (
    <div className={`${styles.moneyLine} ${strong ? styles.moneyStrong : ''}`}>
      <span>
        {label}
        {note ? <span className={styles.moneyNote}>{note}</span> : null}
      </span>
      <span>
        {sign === '-' && cents > 0 ? '− ' : ''}
        {formatMoney(cents)}
      </span>
    </div>
  );
}

/* Why the provider's charge is not a plain amount, per state the server names. */
const CHARGE_NOTES: Record<string, string> = {
  none: 'No card or PayPal payment on this booking',
  pending: 'Run Sync on Finance, SS Bank to load the payment fee',
  unavailable: 'Needs the SS Bank database update',
};
const CHARGE_UNKNOWN: Record<string, string> = { pending: 'Not synced yet', unavailable: 'Not available' };

/**
 * The profit lines under the price summary (client, 22 Dec 2026): what the payment provider charged, then
 * SniffSpace's fees less that charge. Until the charge is known both lines say so and show no guess.
 *
 * @param props - The profit as the server worked it out.
 * @returns The two lines.
 */
function ProfitLines({ profit }: { profit: NonNullable<CustomerPriceSummary['profit']> }) {
  const charge = profit.provider_fee_cents;
  const earned = profit.profit_cents;
  const note = CHARGE_NOTES[profit.state];
  return (
    <>
      <div className={styles.moneyLine}>
        <span>
          <span data-line-label>Payment provider charges</span>
          {note ? <span className={styles.moneyNote}>{note}</span> : null}
        </span>
        <span>{charge == null ? CHARGE_UNKNOWN[profit.state] ?? 'Not known yet' : (charge > 0 ? '− ' : '') + formatMoney(charge)}</span>
      </div>
      <div className={`${styles.moneyLine} ${styles.moneyStrong}`} data-profit={earned == null ? 'unknown' : earned < 0 ? 'loss' : 'profit'}>
        <span>
          <span data-line-label>Actual profit</span>
          <span className={styles.moneyNote}>Total SniffSpace fees less the payment provider’s charges</span>
        </span>
        <span>{earned == null ? '—' : (earned < 0 ? '−' : '') + formatMoney(Math.abs(earned))}</span>
      </div>
    </>
  );
}

export function BookingPriceSummary({ panel }: { panel?: CustomerPriceSummary }) {
  if (!panel) return <p className="text-muted">The booking price breakdown is unavailable.</p>;
  const fees = panel.platform_fees;
  return <div className={styles.customerPrices}>
    <h3>Booking Breakdown</h3>
    {panel.rows.map((line,index) => <div className={styles.moneyLine} key={index}><span>{line.label}</span><span>{line.included ? 'Included' : formatMoney(line.cents)}</span></div>)}
    {panel.subtotal_cents != null && <MoneyLine label="Subtotal" cents={panel.subtotal_cents} strong />}
    {fees.guest_fee_cents > 0 && <MoneyLine label="Guest Booking Fee" cents={fees.guest_fee_cents} />}
    {panel.discount && <><h3>Discounts</h3><MoneyLine label={panel.discount.label} cents={panel.discount.cents} sign="-" /></>}
    <div className={styles.orderValue}><MoneyLine label="Total Order Value (AUD)" cents={panel.total_cents} strong />
      {panel.discount && <small>You saved {formatMoney(panel.discount.cents)} on this booking</small>}</div>
    <div className={styles.earningTotals}>
      <MoneyLine label="Host earns" cents={panel.host_earnings_cents} strong />
      <MoneyLine label="Total SniffSpace fees" cents={fees.total_cents} strong
        note={fees.commission_percent.toLocaleString('en-AU') + '% commission (' + formatMoney(fees.commission_cents) + ') + ' + formatMoney(fees.guest_fee_cents) + ' guest booking fee'} />
      {panel.profit ? <ProfitLines profit={panel.profit} /> : null}
    </div>
  </div>;
}
