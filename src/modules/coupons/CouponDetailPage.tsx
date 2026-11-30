import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay } from '@/lib/format';
import { couponApi, couponKeys, maskedCoupon } from './api';
import styles from './Coupons.module.css';

export default function CouponDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const access = useIdentityAccess();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const record = useQuery({ queryKey: couponKeys.one(id), queryFn: ({ signal }) => couponApi.one(id, signal), enabled: Number.isInteger(id) && id > 0 });
  useEffect(() => { document.title = `Coupon #${rawId} · SniffSpace Admin`; }, [rawId]);
  if (!Number.isInteger(id) || id < 1) return <ErrorState error={new Error('That coupon does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading coupon…" />;
  const coupon = record.data;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try { await couponApi.setStatus(id, !coupon.enabled); await cache.invalidateQueries({ queryKey: couponKeys.all }); toast.success(coupon.enabled ? 'Coupon disabled' : 'Coupon enabled'); }
    catch (error) { toast.error('Could not change coupon status', messageOf(error)); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try { await couponApi.remove(id); await cache.invalidateQueries({ queryKey: couponKeys.all }); toast.success('Coupon deleted'); navigate('/marketing/coupons'); }
    catch (error) { toast.error('Could not delete the coupon', messageOf(error)); setConfirm(false); }
    finally { setBusy(false); }
  };
  return <>
    <PageHead title={access.revealed ? coupon.coupon : maskedCoupon(coupon.coupon, coupon.identity)} subtitle={`Coupon #${id}`} crumbs={[{ label: 'Marketing' }, { label: 'Coupons', to: '/marketing/coupons' }, { label: `#${id}` }]}
      aside={<Badge tone={coupon.status === 'active' ? 'success' : coupon.status === 'expired' ? 'danger' : 'warning'}>{coupon.status.charAt(0).toUpperCase() + coupon.status.slice(1)}</Badge>}
      actions={can('discounts.edit') ? <LinkButton to={`/marketing/coupons/${id}/edit`} variant="primary">Edit coupon</LinkButton> : undefined} />
    <IdentityAccessBar />
    <div className={styles.layout}>
      <Card title="Coupon rules"><dl className={styles.facts}>
        <div><dt>Value</dt><dd>{coupon.coupen_type === 1 ? `$${coupon.discount.toFixed(2)}` : `${coupon.discount}%`}</dd></div>
        <div><dt>Funded by</dt><dd>{coupon.discount_liability === 1 ? 'SniffSpace' : 'Host'}</dd></div>
        <div><dt>Booking dates</dt><dd>{formatDay(coupon.start_date)} to {formatDay(coupon.end_date)}</dd></div>
        <div><dt>Total use limit</dt><dd>{coupon.no_of_coupen_use || 'Unlimited'}</dd></div>
        <div><dt>Uses per customer</dt><dd>{coupon.no_of_coupen_use_user || 'Unlimited'}</dd></div>
        <div><dt>Used</dt><dd>{coupon.totalused}</dd></div>
        <div><dt>Customers</dt><dd>{coupon.allUser ? 'All customers' : coupon.users.map((user) => <Link key={user} to={`/customers/${user}`}>#{user} </Link>)}</dd></div>
        <div><dt>Spaces</dt><dd>{coupon.allSpace ? 'All spaces' : coupon.spaces.map((space) => <Link key={space} to={`/spaces/${space}`}>#{space} </Link>)}</dd></div>
      </dl></Card>
      <Card title="Actions" description="Changing a coupon affects future validation. Existing bookings keep their recorded discount.">
        {can('discounts.edit') ? <div className={styles.actions}>
          <Button type="button" variant="secondary" disabled={busy} onClick={toggle}>{coupon.enabled ? 'Disable coupon' : 'Enable coupon'}</Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => setConfirm(true)}>Delete coupon</Button>
        </div> : null}
        <p className={styles.hint}>A coupon with booking history cannot be deleted. Disable it instead.</p>
      </Card>
    </div>
    <ConfirmDialog open={confirm} title="Delete coupon?" message={`Delete coupon #${id}? This is available only when no booking has used it.`} confirmLabel="Delete coupon" tone="danger" typeToConfirm="DELETE" busy={busy} onConfirm={remove} onCancel={() => setConfirm(false)} />
  </>;
}
