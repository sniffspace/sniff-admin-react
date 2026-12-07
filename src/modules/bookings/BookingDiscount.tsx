// Gift cards on bookings (owner, 3 Dec 2026): a gift-card booking could be neither found nor checked - the list
// said only "Nothing to pay". Each booking now names its gift card or coupon, who bought the card, and whether the
// card's own history records the same amount for that booking. Every value comes from node-admin; this only shows it.
import { Link } from 'react-router';
import { Gift, Ticket, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { formatMoney, upperFirst } from '@/lib/format';
import type { BookingDiscount, BookingGiftCard, GiftCardBuyer } from './api';
import { MoneyLine } from './BookingPriceSummary';
import styles from './Bookings.module.css';

/**
 * Says who bought a gift card; a buyer with an account links to their customer page.
 *
 * @param props.buyer - The buyer from the server; null when the card was not found.
 * @returns The words, or nothing when there is no buyer to name.
 */
function Buyer({ buyer }: { buyer: GiftCardBuyer | null }) {
  const { can } = useAuth();
  if (!buyer) return null;
  if (buyer.kind === 'guest') return <>Bought by the guest</>;
  if (buyer.kind === 'admin') return <>Issued by an admin</>;
  const name = buyer.name ? upperFirst(buyer.name) : buyer.id ? `account #${buyer.id}` : null;
  if (!name) return <>Buyer not recorded</>;
  if (buyer.kind === 'account' && buyer.id && can('customers.view')) {
    return (
      <>
        Bought by <Link to={`/customers/${buyer.id}`}>{name}</Link>
      </>
    );
  }
  return <>Bought by {name}{buyer.kind === 'no_account' ? ' (no account)' : ''}</>;
}

/**
 * Names the card; it opens the card's own page for an admin who may see gift cards.
 *
 * @param props.card - The card from the server.
 * @returns The card's (masked) code, or a warning when the booking names a card that is not there.
 */
function CardName({ card }: { card: BookingGiftCard['card'] }) {
  const { can } = useAuth();
  if (card.missing) return <span className={styles.giftCheck}><TriangleAlert size={12} aria-hidden="true" />Card #{card.id ?? '?'} not found</span>;
  const text = card.code ? `Card ${card.code}` : `Card #${card.id}`;
  return can('discounts.view') && card.id ? <Link to={`/marketing/gift-cards/${card.id}`}>{text}</Link> : <>{text}</>;
}

/**
 * Shows that the card's own history records another amount for this booking (or none at all).
 *
 * @param props.g - The gift card from the server.
 * @returns The amber warning, or nothing when the two agree.
 */
function HistoryCheck({ g }: { g: BookingGiftCard }) {
  if (g.matches) return null;
  return (
    <span className={styles.giftCheck}>
      <TriangleAlert size={12} aria-hidden="true" />
      <span className="visually-hidden">Does not match: </span>
      {g.history ? `Card history: ${formatMoney(g.history.used_cents)}` : 'Not in the card’s history'}
    </span>
  );
}

/**
 * The list cell: the gift card or coupon behind a booking's discount.
 *
 * @param props.discount - The row's discount; null (or absent) when it had none.
 * @returns The cell's content.
 */
export function DiscountCell({ discount }: { discount: BookingDiscount | null | undefined }) {
  if (!discount) return <span className="text-muted">—</span>;
  if (discount.kind === 'coupon') {
    return (
      <span className={styles.discountCell}>
        <span className={styles.discountHead}>
          <Ticket size={14} aria-hidden="true" />
          {discount.label} {formatMoney(discount.amount_cents)}
        </span>
        {discount.title ? <span className={styles.whoSub}>{discount.title}</span> : null}
      </span>
    );
  }
  return (
    <span className={styles.discountCell}>
      <span className={styles.discountHead}>
        <Gift size={14} aria-hidden="true" />
        Gift card {formatMoney(discount.amount_cents)}
      </span>
      <span className={styles.whoSub}><CardName card={discount.card} /></span>
      {discount.card.bought_by ? <span className={styles.whoSub}><Buyer buyer={discount.card.bought_by} /></span> : null}
      <HistoryCheck g={discount} />
      {discount.history && discount.history.restored_cents > 0 ? <span className={styles.whoSub}>{formatMoney(discount.history.restored_cents)} put back on the card</span> : null}
    </span>
  );
}

/**
 * The booking page's payment card: what the gift card paid, which card, who bought it, and the card's history.
 *
 * @param props.g - The gift card from the server.
 * @returns The lines under the payment method.
 */
export function GiftCardPayment({ g }: { g: BookingGiftCard }) {
  return (
    <div className={styles.giftPayment}>
      <MoneyLine label="From the gift card" cents={g.amount_cents} />
      <p className={styles.giftFacts}>
        <CardName card={g.card} />
        {g.card.bought_by ? <> · <Buyer buyer={g.card.bought_by} /></> : null}
      </p>
      {!g.matches ? (
        <p className={styles.giftFacts}>
          <HistoryCheck g={g} />
        </p>
      ) : g.history ? (
        <p className={styles.giftFacts}>The card’s history records the same amount for this booking.</p>
      ) : null}
      {g.history && g.history.restored_cents > 0 ? <p className={styles.giftFacts}>{formatMoney(g.history.restored_cents)} put back on the card.</p> : null}
    </div>
  );
}
