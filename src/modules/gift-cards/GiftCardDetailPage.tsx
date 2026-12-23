import { ScrollArea } from '@/components/common/ScrollArea';
import { Timestamp } from '@/components/common/Timestamp';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { Badge, Button, Card, Field, LinkButton, PageHead, inputClassName, textareaClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar } from '@/modules/identity';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay, formatMoney } from '@/lib/format';
import { GIFT_CARD_STATUS, giftCardsApi, giftCardKeys, giftCardStatus } from './api';
import styles from './GiftCards.module.css';

const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
function Facts({ facts }: { facts: [string, React.ReactNode][] }) {
  return <dl className={styles.facts}>{facts.map(([label, value]) => <div key={label} className={label === 'Message' ? styles.factWide : undefined}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>;
}
export default function GiftCardDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [historyPage, setHistoryPage] = useState(1);
  const record = useQuery({ queryKey: giftCardKeys.one(Number(id), historyPage), queryFn: ({ signal }) => giftCardsApi.one(Number(id), signal, historyPage) });
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [refundReference, setRefundReference] = useState('');
  const [reason, setReason] = useState('');
  useEffect(() => { document.title = `Gift card #${id} · SniffSpace Admin`; }, [id]);
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading gift card…" />;
  const card = record.data;
  const status = giftCardStatus(card, day());
  const remove = async () => {
    if (deleting) return;
    if (!refundReference.trim() || !reason.trim()) { toast.error('Complete both fields', 'Enter the void or refund reference and why the card is being deleted.'); return; }
    setDeleting(true);
    try {
      await giftCardsApi.remove(Number(id), refundReference.trim(), reason.trim());
      await queryClient.invalidateQueries({ queryKey: giftCardKeys.all });
      toast.success('Gift card deleted', 'The card can no longer be used.');
      navigate('/marketing/gift-cards');
    } catch (error) { toast.error('Could not delete the gift card', messageOf(error)); setConfirm(false); void record.refetch(); }
    finally { setDeleting(false); }
  };
  return <>
    <PageHead title={`Gift card #${card.id}`} subtitle={card.coupen_code} crumbs={[{ label: 'Marketing' }, { label: 'Gift cards', to: '/marketing/gift-cards' }, { label: `#${card.id}` }]}
      aside={<Badge tone={GIFT_CARD_STATUS[status].tone} dot>{status}</Badge>}
      actions={can('discounts.edit') ? <LinkButton to={`/marketing/gift-cards/${id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit</LinkButton> : undefined} />
    <IdentityAccessBar />
    <div className={styles.layout}>
      <div className={styles.stack}>
        <Card title="Gift card" description="Value is set when the card is issued and cannot be edited here.">
          <Facts facts={[[ 'Code', card.coupen_code ], [ 'Original value', formatMoney(card.price_cents) ], [ 'Used', formatMoney(card.used_cents) ], [ 'Remaining', formatMoney(card.remaining_cents) ], [ 'Issued', formatDay(card.created) ], [ 'Expires', formatDay(card.expire_date) ], [ 'Delivery date', card.scheduled_date ? formatDay(card.scheduled_date) : 'Not scheduled' ], [ 'Sent', card.sent_at ? 'Yes' : 'No' ], [ 'Payment reference', card.transaction_id ]]}/>
        </Card>
        <Card title="People and message">
          <Facts facts={[[ 'Sender', `${card.from_first_name} ${card.from_last_name}` ], [ 'Sender email', card.from_email ], [ 'Recipient', `${card.to_first_name} ${card.to_last_name}` ], [ 'Recipient email', card.to_email ], [ 'Occasion', card.occasion ], [ 'Message', card.message ]]}/>
        </Card>
        <Card title="Use and restore history" description={`${card.history_total} history entr${card.history_total === 1 ? 'y' : 'ies'} · ${card.booking_count} linked booking${card.booking_count === 1 ? '' : 's'}.`}>
          {card.history_mismatch_cents !== 0 ? <p className={styles.error} role="alert">The stored used amount and signed history differ by {formatMoney(Math.abs(card.history_mismatch_cents))}. Review the source records before making a financial decision.</p> : null}
          <ScrollArea key={historyPage} label="Gift card history" footer={card.history_pagination && card.history_pagination.total_pages > 1 ? <nav aria-label="Gift card history pages" className={styles.historyPager}>
            <span>{card.history_pagination.page_label}</span>
            <div className={styles.actions}><Button type="button" variant="secondary" disabled={card.history_pagination.previous_page === null} onClick={() => { const target = card.history_pagination?.previous_page; if (target != null) setHistoryPage(target); }}>Previous</Button>
              <Button type="button" variant="secondary" disabled={card.history_pagination.next_page === null} onClick={() => { const target = card.history_pagination?.next_page; if (target != null) setHistoryPage(target); }}>Next</Button></div>
          </nav> : null}>
            {card.history.length ? <table className={styles.history}><thead><tr><th>Date</th><th>Event</th><th>Booking</th><th>Balance change</th></tr></thead><tbody>{card.history.map((h) => <tr key={h.id}>
            <td>{<Timestamp value={h.created} />}</td>
            <td>{h.kind === 'restore' ? 'Restored to card' : 'Used for booking'}</td>
            <td>{h.booking_id && h.booking_code ? <Link to={`/bookings/${h.booking_id}`}>#{h.booking_code}</Link> : h.link_status === 'missing' ? 'Booking record unavailable' : 'No booking link'}</td>
            <td className={h.change_cents >= 0 ? styles.credit : styles.debit}>{h.change_cents >= 0 ? '+' : '−'}{formatMoney(Math.abs(h.change_cents))}</td>
          </tr>)}</tbody></table> : <p role="status">This gift card has no use or restore history yet.</p>}
          </ScrollArea>
        </Card>
      </div>
      <div className={styles.stack}>
        <Card title="Actions">
          <div className={styles.stack}>
          <p className={styles.words}>The admin does not send a message when details are changed or a card is issued.</p>
          {can('gift_cards.delete') && card.can_delete ? <>
            <p className={styles.words}>Delete is only for an unsent and unused admin-issued card after its external payment has been voided or refunded.</p>
            <Field label="Void or refund reference" required>{({ id }) => <input id={id} className={inputClassName} value={refundReference} maxLength={194} onChange={(e) => setRefundReference(e.target.value)} />}</Field>
            <Field label="Reason" required>{({ id }) => <textarea id={id} className={textareaClassName} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}</Field>
            <div className={styles.actions}><Button variant="dangerQuiet" onClick={() => setConfirm(true)}>Delete gift card</Button></div>
          </> : <p className={styles.words}>This card cannot be deleted because it has been sent, used, linked to a booking, or was issued outside the admin.</p>}
          </div>
        </Card>
      </div>
    </div>
    <ConfirmDialog open={confirm} title="Delete gift card?" tone="danger" typeToConfirm="DELETE" busy={deleting} onCancel={() => setConfirm(false)} onConfirm={() => void remove()}
      message={`Gift card #${card.id} will be permanently removed. Confirm that its external payment has already been voided or refunded.`} confirmLabel="Delete gift card" />
  </>;
}
