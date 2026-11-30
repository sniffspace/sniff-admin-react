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
    </div>
  </div>;
}
