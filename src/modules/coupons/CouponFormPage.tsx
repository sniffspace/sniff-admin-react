import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { GiftCardDateField } from '@/modules/gift-cards/GiftCardDateField';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { couponApi, couponKeys } from './api';
import type { CouponForm } from './api';
import { AsyncCheckboxPicker } from './AsyncCheckboxPicker';
import styles from './Coupons.module.css';

const EMPTY: CouponForm = { coupon: '', discount_liability: 1, coupen_type: 1, discount: 1, start_date: '', end_date: '', no_of_coupen_use: 0, no_of_coupen_use_user: 0, allUser: 1, allSpace: 1, users: [], spaces: [], status: 1 };
export default function CouponFormPage() {
  const { id: rawId } = useParams();
  const id = rawId ? Number(rawId) : null;
  const edit = id !== null;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const access = useIdentityAccess();
  const [form, setForm] = useState<CouponForm>(EMPTY);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const flight = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  const record = useQuery({ queryKey: couponKeys.one(id || 0), queryFn: ({ signal }) => couponApi.one(id!, signal), enabled: edit && Number.isInteger(id) && id! > 0 });
  useEffect(() => { if (record.data && record.data.identity === 'revealed' && access.revealed && !ready) { const r = record.data; setForm({ coupon: r.coupon, discount_liability: r.discount_liability, coupen_type: r.coupen_type, discount: r.discount, start_date: r.start_date, end_date: r.end_date, no_of_coupen_use: r.no_of_coupen_use, no_of_coupen_use_user: r.no_of_coupen_use_user, allUser: r.allUser, allSpace: r.allSpace, users: r.users, spaces: r.spaces, status: r.enabled ? 1 : 0 }); setReady(true); } }, [record.data, access.revealed, ready]);
  useEffect(() => { if (edit && !access.revealed && ready) { setReady(false); setForm(EMPTY); } }, [edit, access.revealed, ready]);
  useEffect(() => { document.title = `${edit ? 'Edit' : 'Add'} coupon · SniffSpace Admin`; }, [edit]);
  if (!can('discounts.edit')) return <ErrorState error={new Error('Your role cannot change coupons.')} />;
  if (edit && (!Number.isInteger(id) || id! < 1)) return <ErrorState error={new Error('That coupon does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (edit && !record.data) return <PawLoader label="Loading coupon…" />;
  if (edit && (!access.revealed || record.data?.identity !== 'revealed' || !ready)) return <>
    <PageHead title={`Edit coupon #${id}`} subtitle="Enter your access code to reveal and edit this coupon." crumbs={[{ label: 'Marketing' }, { label: 'Coupons', to: '/marketing/coupons' }, { label: 'Edit' }]} />
    <IdentityAccessBar />
    {/* Say plainly why there is no form yet, and show a loader while the coupon opens (owner, 30 Nov 2026: "edit coupon not working"). */}
    {!access.revealed ? <p className={styles.gateNotice} role="status">The edit form opens after you enter your access code. Press “Show real details” above, enter the code, and the form appears here.</p>
      : record.isFetching || record.data?.identity === 'revealed' ? <PawLoader layout="section" label="Opening the coupon…" />
      : <p className={styles.gateNotice} role="alert">The coupon’s details did not open after the access code. <Button variant="secondary" onClick={() => void record.refetch()}>Try again</Button></p>}
  </>;
  const set = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) => { setForm((old) => ({ ...old, [key]: value })); setError(''); setDirty(true); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (flight.current) return;
    if (!form.coupon.trim()) { setError('Please enter a coupon code.'); return; }
    if (!form.start_date || !form.end_date || form.end_date < form.start_date) { setError('Choose a valid start and end date.'); return; }
    if (!Number.isFinite(form.discount) || form.discount <= 0 || form.discount > (form.coupen_type === 2 ? 100 : 99999.99)) { setError('Enter a valid coupon value.'); return; }
    if (form.allUser === 0 && !form.users.length) { setError('Select at least one customer.'); return; }
    if (form.allSpace === 0 && !form.spaces.length) { setError('Select at least one space.'); return; }
    flight.current = true; setBusy(true);
    try {
      const body = { ...form, coupon: form.coupon.trim(), users: form.allUser ? [] : form.users, spaces: form.allSpace ? [] : form.spaces };
      const result = edit ? await couponApi.edit(id!, body) : await couponApi.create(body);
      await cache.invalidateQueries({ queryKey: couponKeys.all });
      toast.success(edit ? 'Coupon updated' : 'Coupon created');
      leaving.current = true;
      navigate(`/marketing/coupons/${result.id}`);
    } catch (cause) { setError(messageOf(cause)); toast.error('Could not save the coupon', messageOf(cause)); }
    finally { flight.current = false; setBusy(false); }
  };
  return <>
    <PageHead title={edit ? 'Edit coupon' : 'Add coupon'} subtitle="These rules are checked when a guest enters the code for a booking." crumbs={[{ label: 'Marketing' }, { label: 'Coupons', to: '/marketing/coupons' }, { label: edit ? `#${id}` : 'New' }]} />
    <IdentityAccessBar />
    <form onSubmit={save} className={styles.formLayout}>
      <div className={styles.stack}>
        <Card title="Coupon value"><div className={styles.grid}>
          <Field label="Coupon code" required hint={`${form.coupon.length} of 50 characters${access.revealed ? '' : ' · hidden until access code'}`}>{({ id: fieldId }) => <input id={fieldId} className={inputClassName} type={access.revealed ? 'text' : 'password'} maxLength={50} value={form.coupon} onChange={(e) => set('coupon', e.target.value)} autoComplete="off" />}</Field>
          <Field label="Funded by" required>{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.discount_liability} onChange={(e) => set('discount_liability', Number(e.target.value) as 1 | 2)}><option value={1}>SniffSpace</option><option value={2}>Host</option></select>}</Field>
          <Field label="Value type" required>{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.coupen_type} onChange={(e) => set('coupen_type', Number(e.target.value) as 1 | 2)}><option value={1}>Fixed amount ($)</option><option value={2}>Percentage (%)</option></select>}</Field>
          <Field label={form.coupen_type === 1 ? 'Amount ($)' : 'Percentage (%)'} required>{({ id: fieldId }) => <input id={fieldId} className={inputClassName} type="number" min="0.01" max={form.coupen_type === 1 ? 99999.99 : 100} step="0.01" value={form.discount} onChange={(e) => set('discount', Number(e.target.value))} />}</Field>
        </div></Card>
        <Card title="Booking dates and limits" description="The customer app checks these dates against the booking date."><div className={styles.grid}>
          <GiftCardDateField label="Start date" value={form.start_date} onChange={(value) => set('start_date', value)} required />
          <GiftCardDateField label="End date" value={form.end_date} min={form.start_date || undefined} onChange={(value) => set('end_date', value)} required />
          <Field label="Total use limit" hint="0 means unlimited.">{({ id: fieldId }) => <input id={fieldId} className={inputClassName} type="number" min={0} max={2147483647} step={1} value={form.no_of_coupen_use} onChange={(e) => set('no_of_coupen_use', Number(e.target.value))} />}</Field>
          <Field label="Uses per customer" hint="0 means unlimited.">{({ id: fieldId }) => <input id={fieldId} className={inputClassName} type="number" min={0} max={2147483647} step={1} value={form.no_of_coupen_use_user} onChange={(e) => set('no_of_coupen_use_user', Number(e.target.value))} />}</Field>
        </div></Card>
        <Card title="Eligible customers"><Field label="Customer scope">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.allUser} onChange={(e) => set('allUser', Number(e.target.value) as 0 | 1)}><option value={1}>All customers</option><option value={0}>Selected customers</option></select>}</Field>
          {form.allUser === 0 ? <><p className={styles.hint}>Search works while real details are hidden.</p><AsyncCheckboxPicker kind="customers" label="Select customers" selected={form.users} onChange={(ids) => set('users', ids)} disabled={busy} /></> : null}
        </Card>
        <Card title="Eligible spaces"><Field label="Space scope">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.allSpace} onChange={(e) => set('allSpace', Number(e.target.value) as 0 | 1)}><option value={1}>All spaces</option><option value={0}>Selected spaces</option></select>}</Field>
          {form.allSpace === 0 ? <AsyncCheckboxPicker kind="spaces" label="Select spaces" selected={form.spaces} onChange={(ids) => set('spaces', ids)} disabled={busy} /> : null}
        </Card>
        <Card title="Availability"><Field label="Coupon status">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.status} onChange={(e) => set('status', Number(e.target.value) as 0 | 1)}><option value={1}>Enabled</option><option value={0}>Disabled</option></select>}</Field></Card>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}><Button type="button" variant="secondary" disabled={busy} onClick={() => navigate(edit ? `/marketing/coupons/${id}` : '/marketing/coupons')}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save coupon</Button></div>
      </div>
      <Card title="Checkout behaviour"><p>Fixed amounts and percentages apply to the booking subtotal. A coupon that covers the whole booking cost may also cover the guest booking fee under the current checkout rule.</p><p>The selected customer and space limits are checked when the code is applied. Existing bookings keep their recorded values.</p></Card>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your coupon changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
