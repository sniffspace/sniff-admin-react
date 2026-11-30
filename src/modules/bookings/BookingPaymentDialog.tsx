import { useQuery } from '@tanstack/react-query';
import { Modal } from '@/components/common/Modal';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { SpaceTime } from '@/components/common/SpaceTime';
import { Button } from '@/components/ui';
import { useIdentityAccess } from '@/modules/identity';
import { upperFirst, formatDateTime, formatMoney } from '@/lib/format';
import { bookingsApi } from './api';
import type { ProviderMoney } from './api';
import styles from './Bookings.module.css';

function providerAmount(m?: ProviderMoney | null) {
  return m ? new Intl.NumberFormat('en-AU', { style: 'currency', currency: m.currency, currencyDisplay: 'code' }).format(Number(m.value)) : null;
}

const statusLabel = (value?: string | null) => value ? upperFirst(value.toLowerCase().replace(/_/g, ' ').replace(/\bcanceled\b/g, 'cancelled')) : null;

/** The colour a provider status reads in: paid is green, refunded or pending amber, failed red. */
const statusTone = (value?: string | null) => {
  const v = String(value || '').toLowerCase();
  if (/succe|complet|captur|paid|approved/.test(v)) return 'good';
  if (/fail|declin|cancel|void|denied/.test(v)) return 'bad';
  if (/refund|pending|process|requires/.test(v)) return 'wait';
  return 'plain';
};

/** Opens the read-only provider record for this booking's payment reference. */
export function BookingPaymentDialog({id, onClose}: {id:number; onClose:()=>void}) {
  const { revealed } = useIdentityAccess();
  const query = useQuery({queryKey:['bookings','payment',id,revealed], queryFn:({signal})=>bookingsApi.payment(id,signal), staleTime:0, gcTime:0, retry:false, refetchOnWindowFocus:false});
  const p = query.data;
  const values = p ? [
    ['Provider reference',p.reference],['Payment intent',p.intent !== p.reference ? p.intent : null],
    ['Charge',p.charge !== p.reference ? p.charge : null],['Order',p.order !== p.reference ? p.order : null],['Method',p.method && upperFirst(p.method)],
    ['Captured',providerAmount(p.captured)],['Refunded',providerAmount(p.refunded)],
    ['Provider fee',providerAmount(p.fee)],['Net received',providerAmount(p.net)],['Payment date',p.created ? formatDateTime(p.created) : null],
  ] : [];
  return <Modal open onClose={onClose} title="Payment details" footer={<><Button variant="secondary" onClick={onClose}>Done</Button><Button loading={query.isFetching} onClick={()=>void query.refetch()}>Refresh payment details</Button></>} description={p?.source === 'provider' ? 'Payment record from ' + p.provider : undefined}>
    {query.error ? <ErrorState compact error={query.error} onRetry={()=>void query.refetch()} /> : !p ? <PawLoader layout="section" label="Checking the payment reference…" /> : <>
      {p.message && <p role="status" className={styles.paymentMessage}>{p.message}</p>}
      {p.source === 'provider' && <>
        <div className={styles.providerSummary}>
          <div><span>{p.provider} payment</span><strong>{providerAmount(p.amount) || p.reference}</strong></div>
          {p.status && <span className={styles.providerStatus} data-tone={statusTone(p.status)}>{statusLabel(p.status)}</span>}
        </div>
        <dl className={styles.paymentFacts}>{values.filter(([,v])=>v != null).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}{label === 'Payment date' && <SpaceTime text={p.created_space_time} />}</dd></div>)}</dl>
      </>}
      {p.transactions?.length ? <ul className={styles.paymentRows}>{p.transactions.map(row=><li key={row.reference}><span>{row.reference}</span><span className={styles.providerStatus} data-tone={statusTone(row.status)}>{statusLabel(row.status)}</span><strong>{providerAmount(row.amount)}</strong></li>)}</ul> : null}
      <h3 className={styles.subhead}>Booking record</h3>
      <dl className={styles.paymentFacts}><div><dt>Payment reference</dt><dd>{p.recorded_reference || 'Not recorded'}</dd></div>
      {p.recorded_paid != null && <div><dt>External payment recorded</dt><dd>{formatMoney(Math.round(Number(p.recorded_paid)*100))}</dd></div>}
      {p.recorded_wallet != null && Number(p.recorded_wallet)>0 && <div><dt>Wallet contribution</dt><dd>{formatMoney(Math.round(Number(p.recorded_wallet)*100))}</dd></div>}</dl>
    </>}
  </Modal>;
}
