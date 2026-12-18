import { ScrollArea } from '@/components/common/ScrollArea';
import { Timestamp } from '@/components/common/Timestamp';
import { BookingPaymentDialog } from './BookingPaymentDialog';
import { BookingPriceSummary, MoneyLine } from './BookingPriceSummary';
import { DebitCreditDialog } from './DebitCreditDialog';
import type { CreditTarget } from './api';
import { BookingMessages } from './BookingMessages';
import creditCardIcon from '@/assets/payment/credit_card.png';
import paypalIcon from '@/assets/payment/paypal_icon.png';
import walletIcon from '@/assets/payment/wallet_icon.png';
import { BookingHistory, LegacyBookingHistory } from './BookingHistory';
import { DogPhoto } from '@/modules/dogs/DogPhoto';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Ban, HandCoins, Home, Landmark, MessagesSquare, UserRound } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { upperFirst, formatLedgerDescription, formatDay, formatMoney, formatNumber, formatWallClock } from '@/lib/format';
import { REFUND_TONE, STATUS_TONE, bookingKeys, bookingsApi, visitTime } from './api';
import type { BookingPerson, BookingRecord } from './api';
import { CancelBookingDialog } from './CancelBookingDialog';
import { GiftCardPayment } from './BookingDiscount';
import { RefundBookingDialog } from './RefundBookingDialog';
import { RefundHistory } from './RefundHistory';
import { CreditHostDialog } from './CreditHostDialog';
import { CloseRefundDialog, MarkRefundSentDialog } from './RefundDialogs';
import type { RefundTarget } from './RefundDialogs';
import styles from './Bookings.module.css';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const PersonLink = ({ p }: { p: BookingPerson | null }) => (p ? <Link to={`/customers/${p.id}`}>{upperFirst(p.name)}</Link> : <span className="text-muted">Unknown</span>);

/**
 * Shows the payment method and recorded contributions for the booking.
 *
 * @param props - The server's booking payment breakdown.
 * @returns The payment panel beside the booking comment.
 */
function PaymentMethod({ m, id }: { m: BookingRecord['money']; id: number }) {
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const icon = { card: creditCardIcon, paypal: paypalIcon, wallet: walletIcon, free: null, unknown: null }[m.payment];
  return (
    <Card title="Payment Method">
      <div className={styles.paymentMethod}>{icon ? <img src={icon} alt="" width={48} height={34} /> : null}<strong>{m.payment === 'card' ? 'Credit Card' : m.payment_label}</strong></div>
      {m.wallet_cents > 0 ? <MoneyLine label="From the wallet" cents={m.wallet_cents} /> : null}
      {m.other_cents > 0 ? <MoneyLine label={m.payment === 'paypal' ? 'By PayPal' : m.payment === 'card' ? 'By card' : 'Other payment'} cents={m.other_cents} /> : null}
      {m.gift_card ? <GiftCardPayment g={m.gift_card} /> : null}
      {m.payment_reference ? (
        <p className={styles.reference}>
          Payment reference {can('finance.view') ? <button type="button" className={styles.paymentRef} onClick={() => setOpen(true)}>{m.payment_reference}</button> : <code>{m.payment_reference}</code>}
        </p>
      ) : null}
      {open && can('finance.view') && <BookingPaymentDialog id={id} onClose={() => setOpen(false)} />}
    </Card>
  );
}

/** A refund from an admin cancellation: what is owed, and what was done about it. */
function RefundCard({ d, canRefund, onSent, onClose }: { d: BookingRecord; canRefund: boolean; onSent: (t: RefundTarget) => void; onClose: (t: RefundTarget) => void }) {
  const r = d.refund;
  if (!r) return null;
  const target: RefundTarget = { bookingId: d.booking.id, code: d.booking.code || String(d.booking.id), amountCents: r.amount_cents, guestName: d.guest?.name, paidBy: d.money.payment_label };
  return (
    <Card title="Refund">
      <dl className={styles.facts}>
        <Fact label="State">
          <Badge tone={REFUND_TONE[r.state]} dot>
            {r.state_label}
          </Badge>
        </Fact>
        {r.state === 'to_send' ? <Fact label="To send by hand">{formatMoney(r.amount_cents)}</Fact> : null}
        {r.state === 'sent' && r.sent && r.sent.method === 'credit' ? (
          <Fact label="Credited to the guest’s wallet">
            {formatMoney(r.sent.amount_cents)}
            <span className={styles.contact}>
              {r.sent.at_cancel ? 'When the booking was cancelled' : 'Marked as a Sniffspace credit'}
              {r.sent.by ? `, by ${r.sent.by}` : ''}
              {r.sent.at ? ` · ${formatWallClock(r.sent.at)}` : ''}
            </span>
          </Fact>
        ) : null}
        {r.state === 'sent' && r.sent && r.sent.method !== 'credit' ? (
          <Fact label="Sent">
            {formatMoney(r.sent.amount_cents)} by {r.sent.method_label.toLowerCase()}
            {r.sent.reference ? ` · reference ${r.sent.reference}` : ''}
            <span className={styles.contact}>
              {r.sent.by ? `Marked by ${r.sent.by}` : ''}
              {r.sent.at ? ` on ${formatWallClock(r.sent.at)}` : ''}
              {r.sent.note ? ` · ${r.sent.note}` : ''}
            </span>
          </Fact>
        ) : null}
        {r.state === 'none' && r.closed ? (
          <Fact label="Closed without paying">
            {formatMoney(r.closed.was_cents)} was to be sent. {r.closed.reason}
            <span className={styles.contact}>{r.closed.by ? `By ${r.closed.by}` : ''}</span>
          </Fact>
        ) : null}
        {r.state === 'none' && !r.closed ? <Fact label="Refund">No refund on this cancellation.</Fact> : null}
        {r.cancelled_by ? (
          <Fact label="Cancelled by">
            {r.cancelled_by.name}, for the {r.side}
            {r.cancelled_at ? ` · ${formatWallClock(r.cancelled_at)}` : ''}
          </Fact>
        ) : null}
        {r.gift_card_restored_cents ? <Fact label="Gift card">{formatMoney(r.gift_card_restored_cents)} put back on the card.</Fact> : null}
      </dl>
      {r.state === 'to_send' && canRefund ? (
        <div className={styles.cardActions}>
          <Button variant="primary" onClick={() => onSent(target)}>
            Mark as sent
          </Button>
          <Button variant="secondary" onClick={() => onClose(target)}>
            No refund after all
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** One booking: the visit, the dogs, the money both ways, the people, and everything that happened to it. */
export default function BookingDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  /* Opened from the list, the page leads back to that list with its filters, sort and page; otherwise to the plain list. */
  const listQuery = (useLocation().state as { listQuery?: unknown } | null)?.listQuery;
  const backTo = '/bookings' + (typeof listQuery === 'string' && listQuery.startsWith('?') ? listQuery : '');
  const valid = Number.isInteger(id) && id > 0;
  const record = useQuery({ queryKey: bookingKeys.one(id), queryFn: ({ signal }) => bookingsApi.one(id, signal), enabled: valid });
  const { can } = useAuth();
  const [debit, setDebit] = useState<CreditTarget | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [creditHostOpen, setCreditHostOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [sending, setSending] = useState<RefundTarget | null>(null);
  const [closing, setClosing] = useState<RefundTarget | null>(null);
  useEffect(() => {
    document.title = `Booking ${record.data?.booking.code || rawId || ''} · Bookings · SniffSpace Admin`;
  }, [rawId, record.data]);

  if (!valid) return <ErrorState error={new Error('That booking does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading the booking…" />;
  const d = record.data;
  const b = d.booking;
  const title = `Booking #${b.code || b.id}`;
  return (
    <>
      <PageHead
        title={title}
        crumbs={[{ label: 'Operations' }, { label: 'Bookings', to: backTo }, { label: title }]}
        subtitle={`${formatDay(b.date)} · Space time · ${visitTime(b.from)} – ${visitTime(b.to)}${b.zone ? ` ${b.zone}` : ''} · ${d.space.name || 'Unknown space'}`}
        aside={
          <span className={styles.badges}>
            <Badge tone={STATUS_TONE[b.status]} dot>
              {b.status_label}
            </Badge>
            {b.joined ? <Badge tone="info">Friend’s booking</Badge> : b.invited_friends ? <Badge tone="info">Invited friends</Badge> : null}
          </span>
        }
        actions={
          <>
            <LinkButton to={backTo} variant="secondary" icon={<ArrowLeft size={16} aria-hidden="true" />}>
              Back to bookings
            </LinkButton>
            {d.actions?.can_cancel && can('bookings.cancel') ? (
              <Button variant="dangerQuiet" icon={<Ban size={16} aria-hidden="true" />} onClick={() => setCancelOpen(true)}>
                Cancel booking
              </Button>
            ) : null}
            {d.booking.status !== 'other' && can('bookings.refund') ? (
              <Button variant="secondary" icon={<HandCoins size={16} aria-hidden="true" />} onClick={() => setRefundOpen(true)}>
                Refund booking
              </Button>
            ) : null}
            {d.host && can('bookings.refund') ? (
              <Button variant="secondary" icon={<HandCoins size={16} aria-hidden="true" />} onClick={() => setCreditHostOpen(true)}>
                Credit the host
              </Button>
            ) : null}
            {d.space.id ? (
              <LinkButton to={`/spaces/${d.space.id}`} variant="secondary" icon={<Home size={16} aria-hidden="true" />}>
                Space
              </LinkButton>
            ) : null}
            {d.guest ? (
              <LinkButton to={`/customers/${d.guest.id}`} variant="secondary" icon={<UserRound size={16} aria-hidden="true" />}>
                Guest
              </LinkButton>
            ) : null}
          </>
        }
      />
      {d.notice ? (
        <p className={styles.notice} role="status">
          {d.notice}
        </p>
      ) : null}

      <IdentityAccessBar />

      <div className={styles.recordLayout}>
          <Card title="Booking Details">
            <dl className={styles.visitFacts}>
              <Fact label="Booking Number">#{b.code || b.id}</Fact>
              <Fact label="Booked Status">{b.status_label}</Fact>
              <Fact label="Booked Date">{formatDay(b.date)}</Fact>
              <Fact label="Booked Time (space time)">
                {visitTime(b.from)} – {visitTime(b.to)}
                {b.zone ? ` ${b.zone}` : ''}
              </Fact>
              <Fact label="Review Status">{b.status === 'completed' ? 'Guest: ' + (d.reviews.some(r => r.kind === 'space') ? 'Review Given' : 'Review Not Given') + ' · Host: ' + (d.reviews.some(r => r.kind !== 'space') ? 'Review Given' : 'Review Not Given') : '—'}</Fact>
              {d.money.liable ? <Fact label="Discount paid by">{d.money.liable}</Fact> : null}
              <Fact label="People coming">
                {b.adults === null ? '—' : `${b.adults} adult${b.adults === 1 ? '' : 's'}`}
                {b.kids ? `, ${b.kids} child${b.kids === 1 ? '' : 'ren'}` : ''}
                {b.adult_names ? ` (${b.adult_names})` : ''}
              </Fact>
              <Fact label="Booked">{b.booked ? <Timestamp value={b.booked} wall /> : '—'}</Fact>
              {b.completed ? <Fact label="Completed">{<Timestamp value={b.completed} wall />}</Fact> : null}
              {b.joined ? (
                <Fact label="Joined booking">
                  <Link to={`/bookings/${b.joined.id}`}>#{b.joined.code ?? b.joined.id}</Link> as an invited friend
                </Fact>
              ) : null}
            </dl>
          </Card>

        <div className={styles.detailPair}>
          {(['host', 'guest'] as const).map((role) => {
            const person = d[role];
            return <Card key={role} title={role === 'host' ? 'Host Detail' : 'Guest Details'}>
              <dl className={styles.facts}>
                {role === 'host' ? <><Fact label="Name">
                {d.space.id && d.space.listed ? <Link to={`/spaces/${d.space.id}`}>{upperFirst(d.space.name)}</Link> : `${d.space.name || 'Unknown'}${d.space.id && !d.space.listed ? ' (no longer listed)' : ''}`}
              </Fact>
              <Fact label="Address">{d.space.address || '—'}</Fact></> : null}
                <Fact label="Owner Name"><PersonLink p={person} /></Fact>
                <Fact label="Owner Email">{person?.email || '—'}</Fact>
                <Fact label="Owner Mobile">{person?.mobile || '—'}</Fact>
              </dl>
              {role === 'host' && person && can('customers.view') && can('customers.bank') && can('customers.edit') ?
                <div className={styles.cardActions}>
                  <LinkButton to={`/customers/${person.id}?tab=bank`} variant="secondary" icon={<Landmark size={16} aria-hidden="true" />}>Manage bank details</LinkButton>
                </div> : null}
            </Card>;
          })}
        </div>

          <Card title={`Dogs (${d.dogs.length})`}>
            {d.dogs.length ? (
              <ScrollArea label="Dogs on this booking"><table className={styles.dogTable}>
                <thead><tr><th scope="col">Dog Name</th><th scope="col">Gender</th><th scope="col">Size of Dog</th><th scope="col">Price</th></tr></thead>
                <tbody>
                {d.dogs.map((g) => (
                  <tr key={g.id}>
                    <td><span className={styles.dogIdentity}><DogPhoto src={g.photo} name={g.name} className={styles.dogPhoto} />
                      <span><strong>{g.dog_id ? <Link to={`/dogs/${g.dog_id}`}>{upperFirst(g.name) || 'Unnamed dog'}</Link> : upperFirst(g.name) || 'Unnamed dog'}</strong><small>{[g.weight && `${g.weight} kg`, g.desexed && `Desexed: ${upperFirst(g.desexed)}`].filter(Boolean).join(' \u00b7 ')}</small></span>
                    </span></td>
                    <td>{upperFirst(g.gender) || '\u2014'}</td><td>{upperFirst(g.size) || '\u2014'}</td>
                    <td>{g.cost_cents === 0 ? 'Included' : formatMoney(g.cost_cents)}</td>
                  </tr>
                ))}
              </tbody></table></ScrollArea>
            ) : (
              <p className="text-muted">No dogs are recorded on this booking.</p>
            )}
          </Card>

          {/* How the guest paid beside what it came to, the summary on the right (owner, 18 Dec 2026). */}
          <div className={styles.detailPair}>
            <PaymentMethod m={d.money} id={id} />
            <Card title="Price Summary">
              <BookingPriceSummary panel={d.money.price_summary} />
            </Card>
          </div>

          <div className={styles.detailPair}>
          <Card title="Booking comment"><p className={styles.comment}>{b.comment || 'No comment recorded.'}</p></Card>
          <Card title="Wallet and host earnings">
            <h3 className={styles.subhead}>Guest wallet</h3>
            {d.wallet.length ? (
              <ul className={styles.ledger}>
                {d.wallet.map((w) => (
                  <li key={w.id}>
                    <span>
                      {formatLedgerDescription(w.description || '') || (w.type === 'credit' ? 'Credit' : 'Debit')}
                      <span className={styles.whoSub}>
                        {formatDay(w.day)} · <PersonLink p={w.person} /> · balance {formatMoney(w.balance_cents)}
                      </span>
                    </span>
                    <span className={w.type === 'credit' ? styles.credit : styles.debit}>
                      {w.type === 'credit' ? '+' : '−'}
                      {formatMoney(w.amount_cents)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No wallet entries for this booking.</p>
            )}
            <h3 className={styles.subhead}>Host earnings</h3>
            {d.host_ledger.length ? (
              <ul className={styles.ledger}>
                {d.host_ledger.map((h) => (
                  <li key={h.id}>
                    <span>
                      {formatLedgerDescription(h.description || '') || (h.type === 'credit' ? 'Credit' : 'Debit')}
                      <span className={styles.whoSub}>
                        {formatDay(h.day)}{h.balance_cents != null ? ' · balance ' + formatMoney(h.balance_cents) : ''}
                        {' · '}{h.paid_out ? `paid out ${formatDay(h.paid_day)}` : 'not paid out yet'}
                      </span>
                    </span>
                    <span className={h.type === 'credit' ? styles.credit : styles.debit}>
                      {h.type === 'credit' ? '+' : '−'}
                      {formatMoney(h.amount_cents)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">{b.status === 'upcoming' ? 'The host is credited when the booking completes.' : 'No host earnings entries for this booking.'}</p>
            )}
          </Card>
          </div>

          <RefundCard d={d} canRefund={can('bookings.refund')} onSent={setSending} onClose={setClosing} />
          <RefundHistory bookingId={d.booking.id} />
          {d.cancellation ? (
            <Card title="Cancellation">
              <dl className={styles.facts}>
                <Fact label="Cancelled by">
                  {d.cancellation.by_label}
                  {d.cancellation.who ? (
                    <>
                      {' '}
                      (<PersonLink p={d.cancellation.who} />)
                    </>
                  ) : null}
                </Fact>
                <Fact label="Reason">{d.cancellation.reason || <span className="text-muted">No reason given</span>}</Fact>
              </dl>
            </Card>
          ) : null}

          {d.linked.length || d.invitations.length ? (
            <Card title="Invited friends">
              {d.linked.length ? (
                <ul className={styles.plainList}>
                  {d.linked.map((l) => (
                    <li key={l.id}>
                      <Link to={`/bookings/${l.id}`}>#{l.code || l.id}</Link> · {l.relation === 'joined' ? 'the booking this friend joined' : 'a friend’s booking'} · <PersonLink p={l.guest} /> ·{' '}
                      <Badge tone={STATUS_TONE[l.status]}>{l.status_label}</Badge> · {formatMoney(l.total_cents)}
                    </li>
                  ))}
                </ul>
              ) : null}
              {d.invitations.length ? (
                <>
                  <h3 className={styles.subhead}>Invitations sent</h3>
                  <ul className={styles.plainList}>
                    {d.invitations.map((i) => (
                      <li key={i.id}>
                        {i.name || 'No name'} · {i.email || 'no email'} · {i.accepted ? <Badge tone="success">Accepted</Badge> : <Badge tone="neutral">Not accepted</Badge>}
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Card>
          ) : null}

          <div className={styles.detailPair}>
          {(['space', 'dog', ...(d.reviews.some(r => r.kind === 'guest') ? ['guest'] : [])]).map(kind => {
            const reviews = d.reviews.filter(r => r.kind === kind);
            return <Card key={kind} title={kind === 'space' ? 'Space Review' : kind === 'dog' ? 'Dog Review' : 'Guest Review'}>
            {reviews.length ? (
              <ul className={styles.plainList}>
                {reviews.map((r) => (
                  <li key={r.id}>
                    <span className={styles.reviewHead}>
                      <Link to={`/reviews/${r.id}`}>{r.kind_label}</Link>
                      {r.rating !== null ? <span>{r.rating.toFixed(1)} ★</span> : null}
                      {r.visible ? null : <Badge tone="warning">Hidden</Badge>}
                    </span>
                    <span className={styles.whoSub}>
                      by <PersonLink p={r.author} />
                      {r.dog ? ` about ${r.dog.name}` : ''}
                      {r.created ? ` · ${formatWallClock(r.created)}` : ''}
                    </span>
                    {r.text ? <p className={styles.reviewText}>{r.text}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No review recorded.</p>
            )}
          </Card>;
          })}</div>

          <Card title="Chat detail">
            <p className={styles.chatLine}>
              <MessagesSquare size={18} aria-hidden="true" />
              {d.chat.messages ? `${formatNumber(d.chat.messages)} message${d.chat.messages === 1 ? '' : 's'} between the guest and the host${d.chat.last_at ? `, the last on ${formatWallClock(d.chat.last_at)}` : ''}.` : 'The guest and the host have not messaged about this booking.'}
            </p>
            {d.chat.messages > 0 && can('chat.view') ? <BookingMessages key={id} id={id} /> : null}
          </Card>
          {d.history_mode === 'paged' ? <BookingHistory bookingId={id} /> : <LegacyBookingHistory record={d} />}
      </div>
      {debit && can('bookings.refund') ? <DebitCreditDialog id={debit.bookingId ?? id} target={debit} close={() => setDebit(null)} /> : null}
      {can('bookings.cancel') ? <CancelBookingDialog open={cancelOpen} bookingId={d.booking.id} code={d.booking.code || String(d.booking.id)} onClose={() => setCancelOpen(false)} /> : null}
      {can('bookings.refund') ? (
        <RefundBookingDialog open={refundOpen} bookingId={d.booking.id} code={d.booking.code || String(d.booking.id)} onDebit={target => { setRefundOpen(false); setDebit(target); }} onClose={() => setRefundOpen(false)} />
      ) : null}
      {can('bookings.refund') ? <CreditHostDialog priceSummary={d.money.price_summary} open={creditHostOpen} bookingId={d.booking.id} code={d.booking.code || String(d.booking.id)} onDebit={row => { setCreditHostOpen(false); setDebit({ side: "host", row }); }} onClose={() => setCreditHostOpen(false)} /> : null}
      <MarkRefundSentDialog target={sending} onClose={() => setSending(null)} />
      <CloseRefundDialog target={closing} onClose={() => setClosing(null)} />
    </>
  );
}
