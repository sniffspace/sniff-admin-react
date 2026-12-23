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
import { fieldOf, messageOf } from '@/lib/http';
import { couponApi, couponKeys } from './api';
import type { CouponForm } from './api';
import { AsyncCheckboxPicker } from './AsyncCheckboxPicker';
import styles from './Coupons.module.css';

/* A validation message sits under its own field, every problem at once (owner, 3 Dec 2026). */
type CouponErrors = Partial<Record<'coupon' | 'discount' | 'start_date' | 'end_date' | 'no_of_coupen_use' | 'no_of_coupen_use_user' | 'users' | 'spaces', string>>;
const SHOWN: readonly string[] = ['coupon', 'discount', 'start_date', 'end_date', 'no_of_coupen_use', 'no_of_coupen_use_user', 'users', 'spaces'];
/* Changing one of these form values clears the message of the field named beside it. */
const CLEARS: Partial<Record<keyof CouponForm, keyof CouponErrors>> = { coupon: 'coupon', discount: 'discount', coupen_type: 'discount', start_date: 'start_date', end_date: 'end_date', no_of_coupen_use: 'no_of_coupen_use', no_of_coupen_use_user: 'no_of_coupen_use_user', users: 'users', allUser: 'users', spaces: 'spaces', allSpace: 'spaces' };

/**
 * Finds every problem in a coupon before it is sent.
 *
 * @param form - The values on the form.
 * @returns One message per field at fault; empty when the coupon can be sent.
 */
function problemsOf(form: CouponForm): CouponErrors {
  const problems: CouponErrors = {};
  if (!form.coupon.trim()) problems.coupon = 'Please enter a coupon code.';
  if (!Number.isFinite(form.discount) || form.discount <= 0 || form.discount > (form.coupen_type === 2 ? 100 : 99999.99)) problems.discount = 'Enter a valid coupon value.';
  if (!form.start_date) problems.start_date = 'Please select a start date.';
  if (!form.end_date) problems.end_date = 'Please select an end date.';
  else if (form.start_date && form.end_date < form.start_date) problems.end_date = 'The end date cannot be before the start date.';
  /* The browser used to refuse these two; the form checks them itself now, in the server's own words. */
  const whole = (value: number) => Number.isInteger(value) && value >= 0 && value <= 2147483647;
  if (!whole(form.no_of_coupen_use)) problems.no_of_coupen_use = 'Enter the total uses as a whole number, 0 or more.';
  if (!whole(form.no_of_coupen_use_user)) problems.no_of_coupen_use_user = 'Enter the uses per customer as a whole number, 0 or more.';
  if (form.allUser === 0 && !form.users.length) problems.users = 'Select at least one customer.';
  if (form.allSpace === 0 && !form.spaces.length) problems.spaces = 'Select at least one space.';
  return problems;
}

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
  const [errors, setErrors] = useState<CouponErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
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
  const set = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) => {
    setForm((old) => ({ ...old, [key]: value }));
    const cleared = CLEARS[key];
    if (cleared) setErrors((old) => { if (!old[cleared]) return old; const next = { ...old }; delete next[cleared]; return next; });
    setDirty(true);
  };
  /* The message is drawn first, so the field is marked by the time focus looks for it (a picker button carries data-invalid). */
  const focusFirstProblem = () => window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus());
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (flight.current) return;
    const problems = problemsOf(form);
    if (Object.keys(problems).length) { setErrors(problems); focusFirstProblem(); return; }
    flight.current = true; setBusy(true);
    try {
      const body = { ...form, coupon: form.coupon.trim(), users: form.allUser ? [] : form.users, spaces: form.allSpace ? [] : form.spaces };
      const result = edit ? await couponApi.edit(id!, body) : await couponApi.create(body);
      await cache.invalidateQueries({ queryKey: couponKeys.all });
      toast.success(edit ? 'Coupon updated' : 'Coupon created');
      leaving.current = true;
      navigate(`/marketing/coupons/${result.id}`);
    } catch (cause) {
      /* The failure is a toast; when the server names a field this form shows, its words go under that field too. */
      const field = fieldOf(cause);
      if (field && SHOWN.includes(field)) { setErrors({ [field]: messageOf(cause) }); focusFirstProblem(); }
      toast.error('Could not save the coupon', messageOf(cause));
    }
    finally { flight.current = false; setBusy(false); }
  };
  return <>
    <PageHead title={edit ? 'Edit coupon' : 'Add coupon'} subtitle="These rules are checked when a guest enters the code for a booking." crumbs={[{ label: 'Marketing' }, { label: 'Coupons', to: '/marketing/coupons' }, { label: edit ? `#${id}` : 'New' }]} />
    <IdentityAccessBar />
    <form ref={formRef} onSubmit={save} noValidate className={styles.formLayout}>
      <div className={styles.stack}>
        <Card title="Coupon value"><div className={styles.grid}>
          <Field label="Coupon code" required error={errors.coupon} hint={`${form.coupon.length} of 50 characters${access.revealed ? '' : ' · hidden until access code'}`}>{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} type={access.revealed ? 'text' : 'password'} maxLength={50} value={form.coupon} onChange={(e) => set('coupon', e.target.value)} autoComplete="off" />}</Field>
          <Field label="Funded by" required>{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.discount_liability} onChange={(e) => set('discount_liability', Number(e.target.value) as 1 | 2)}><option value={1}>SniffSpace</option><option value={2}>Host</option></select>}</Field>
          <Field label="Value type" required>{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.coupen_type} onChange={(e) => set('coupen_type', Number(e.target.value) as 1 | 2)}><option value={1}>Fixed amount ($)</option><option value={2}>Percentage (%)</option></select>}</Field>
          <Field label={form.coupen_type === 1 ? 'Amount ($)' : 'Percentage (%)'} required error={errors.discount}>{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} type="number" min="0.01" max={form.coupen_type === 1 ? 99999.99 : 100} step="0.01" value={form.discount} onChange={(e) => set('discount', Number(e.target.value))} />}</Field>
        </div></Card>
        <Card title="Booking dates and limits" description="The customer app checks these dates against the booking date."><div className={styles.grid}>
          <GiftCardDateField label="Start date" value={form.start_date} onChange={(value) => set('start_date', value)} error={errors.start_date} required />
          <GiftCardDateField label="End date" value={form.end_date} min={form.start_date || undefined} onChange={(value) => set('end_date', value)} error={errors.end_date} required />
          <Field label="Total use limit" hint="0 means unlimited." error={errors.no_of_coupen_use}>{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} type="number" min={0} max={2147483647} step={1} value={form.no_of_coupen_use} onChange={(e) => set('no_of_coupen_use', Number(e.target.value))} />}</Field>
          <Field label="Uses per customer" hint="0 means unlimited." error={errors.no_of_coupen_use_user}>{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} type="number" min={0} max={2147483647} step={1} value={form.no_of_coupen_use_user} onChange={(e) => set('no_of_coupen_use_user', Number(e.target.value))} />}</Field>
        </div></Card>
        <Card title="Eligible customers"><Field label="Customer scope">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.allUser} onChange={(e) => set('allUser', Number(e.target.value) as 0 | 1)}><option value={1}>All customers</option><option value={0}>Selected customers</option></select>}</Field>
          {form.allUser === 0 ? <><p className={styles.hint}>Search works while real details are hidden.</p><AsyncCheckboxPicker kind="customers" label="Select customers" selected={form.users} onChange={(ids) => set('users', ids)} disabled={busy} error={errors.users} /></> : null}
        </Card>
        <Card title="Eligible spaces"><Field label="Space scope">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.allSpace} onChange={(e) => set('allSpace', Number(e.target.value) as 0 | 1)}><option value={1}>All spaces</option><option value={0}>Selected spaces</option></select>}</Field>
          {form.allSpace === 0 ? <AsyncCheckboxPicker kind="spaces" label="Select spaces" selected={form.spaces} onChange={(ids) => set('spaces', ids)} disabled={busy} error={errors.spaces} /> : null}
        </Card>
        <Card title="Availability"><Field label="Coupon status">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.status} onChange={(e) => set('status', Number(e.target.value) as 0 | 1)}><option value={1}>Enabled</option><option value={0}>Disabled</option></select>}</Field></Card>
        <Card title="Checkout behaviour" className={styles.words}><p>Fixed amounts and percentages apply to the booking subtotal. A coupon that covers the whole booking cost may also cover the guest booking fee under the current checkout rule.</p><p>The selected customer and space limits are checked when the code is applied. Existing bookings keep their recorded values.</p></Card>
        <div className={styles.saveBar}><Button type="button" variant="secondary" disabled={busy} onClick={() => navigate(edit ? `/marketing/coupons/${id}` : '/marketing/coupons')}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save coupon</Button></div>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your coupon changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
