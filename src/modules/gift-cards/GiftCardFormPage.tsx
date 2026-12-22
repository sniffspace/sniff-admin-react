import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar } from '@/modules/identity';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { giftCardsApi, giftCardKeys } from './api';
import type { GiftCardDetails, GiftCardEdit } from './api';
import { formatDay } from '@/lib/format';
import { GiftCardDateField } from './GiftCardDateField';
import styles from './GiftCards.module.css';

type Form = GiftCardDetails & { price: string; scheduled_date: string; expire_date: string; payment_reference: string };
const empty: Form = { from_first_name: '', from_last_name: '', from_email: '', from_number: '', to_first_name: '', to_last_name: '', to_email: '', occasion: '', message: '', price: '', scheduled_date: '', expire_date: '', payment_reference: '' };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const expiryDay = (issued: string) => { const date = new Date(`${issued}T00:00:00Z`); date.setUTCFullYear(date.getUTCFullYear() + 3); return date.toISOString().slice(0, 10); };
const nextDay = (day: string) => { const date = new Date(`${day}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10); };
const emailOk = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const fields: { key: keyof GiftCardDetails; label: string; max: number; email?: boolean }[] = [
  { key: 'to_first_name', label: 'Recipient’s first name', max: 50 }, { key: 'to_last_name', label: 'Recipient’s surname', max: 50 },
  { key: 'to_email', label: 'Recipient’s email', max: 254, email: true },
  { key: 'from_first_name', label: 'Sender’s first name', max: 50 }, { key: 'from_last_name', label: 'Sender’s surname', max: 50 },
  { key: 'from_email', label: 'Sender’s email', max: 254, email: true },
];
const occasions = ['Birthday 🎂', 'Christmas 🎄', "Mother's Day 💐", "Father's Day 🦴", 'Just Because 🐾'];
function validate(form: Form, creating: boolean, sent: boolean, currentExpiry: string, issued: string): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const f of sent ? [] : fields) {
    const value = String(form[f.key] || '').trim();
    if (!value) errors[f.key] = `Please enter ${f.label.toLowerCase()}.`;
    else if (value.length > f.max) errors[f.key] = `${f.label} can be up to ${f.max} characters.`;
    else if (/[<>]/.test(value)) errors[f.key] = `${f.label} cannot contain < or >.`;
    else if (f.email && !emailOk(value)) errors[f.key] = `Enter a valid ${f.label.toLowerCase()}.`;
  }
  if (!sent) {
    if (!/^04\d{8}$/.test(form.from_number.trim())) errors.from_number = 'Enter a valid 10-digit Australian mobile number.';
    if (String(form.occasion || '').length > 50) errors.occasion = 'Occasion can be up to 50 characters.';
    if (String(form.message || '').length > 500) errors.message = 'Message can be up to 500 characters.';
    if (/[<>]/.test(`${form.occasion || ''}${form.message || ''}`)) errors.message = 'Occasion and message cannot contain < or >.';
  }
  if (creating) {
    const amount = Number(form.price);
    if (!Number.isFinite(amount) || amount < 0.01 || amount > 99999.99 || !/^\d+(\.\d{1,2})?$/.test(form.price)) errors.price = 'Enter a value from $0.01 to $99,999.99 with up to two decimal places.';
    if (form.scheduled_date && form.scheduled_date < today()) errors.scheduled_date = 'Choose today or a later delivery date.';
    if (form.scheduled_date && form.scheduled_date > expiryDay(today())) errors.scheduled_date = 'Choose a delivery date before the gift card expires.';
    if (!form.payment_reference.trim()) errors.payment_reference = 'Please enter the external payment reference.';
    else if (/[<>]/.test(form.payment_reference)) errors.payment_reference = 'The payment reference cannot contain < or >.';
  } else {
    const minimum = [currentExpiry, expiryDay(issued), nextDay(today())].sort().at(-1) || currentExpiry;
    if (!form.expire_date || form.expire_date < minimum) errors.expire_date = 'Expiry can only be extended beyond the current and original three-year dates.';
    if (!sent && form.scheduled_date && (form.scheduled_date < today() || form.scheduled_date > form.expire_date)) errors.scheduled_date = 'Choose a delivery date from today until expiry.';
  }
  return errors;
}
export default function GiftCardFormPage() {
  const { id } = useParams();
  const creating = !id;
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const record = useQuery({ queryKey: giftCardKeys.one(Number(id)), queryFn: ({ signal }) => giftCardsApi.one(Number(id), signal), enabled: !creating });
  const [form, setForm] = useState<Form>(empty);
  const formRef = useRef<HTMLFormElement>(null);
  const [loadedId, setLoadedId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const busyRef = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => { document.title = `${creating ? 'Add' : 'Edit'} gift card · SniffSpace Admin`; }, [creating]);
  useEffect(() => {
    if (creating || !record.data || record.data.identity !== 'revealed' || loadedId === id) return;
    const card = record.data;
    setForm({ from_first_name: card.from_first_name || '', from_last_name: card.from_last_name || '', from_email: card.from_email || '', from_number: card.from_number || '', to_first_name: card.to_first_name || '', to_last_name: card.to_last_name || '', to_email: card.to_email || '', occasion: card.occasion || '', message: card.message || '', price: '', scheduled_date: card.scheduled_date || '', expire_date: card.expire_date || '', payment_reference: '' });
    setLoadedId(id || '');
  }, [creating, record.data, loadedId, id]);
  if (!can('discounts.edit')) return <ErrorState error={new Error('Your role cannot change gift cards.')} />;
  if (!creating && record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!creating && !record.data) return <PawLoader label="Loading gift card…" />;
  if (!creating && record.data?.identity !== 'revealed') return <>
    <PageHead title={`Edit gift card #${id}`} subtitle="Enter your access code to see and edit the sender and recipient details." crumbs={[{ label: 'Marketing' }, { label: 'Gift cards', to: '/marketing/gift-cards' }, { label: 'Edit' }]} />
    <IdentityAccessBar />
    {/* Say plainly why there is no form yet, show a loader while the card opens, and never hide an
        error behind the access-code line (owner, 30 Nov 2026: "edit giftcard also not working"). */}
    {record.error ? <ErrorState error={record.error} onRetry={() => void record.refetch()} />
      : record.isFetching ? <PawLoader layout="section" label="Opening the gift card…" />
      : <p className={styles.gateNotice} role="status">The edit form opens after you enter your access code. Press “Show real details” above, enter the code, and the form appears here.</p>}
  </>;
  const set = (key: keyof Form, value: string) => { setForm((old) => ({ ...old, [key]: value })); setErrors((old) => ({ ...old, [key]: '' })); setDirty(true); };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busyRef.current) return;
    const sent = Boolean(record.data?.sent_at);
    const problems = validate(form, creating, sent, record.data?.expire_date || '', record.data?.created || today());
    if (Object.keys(problems).length) {
      setErrors(problems);
      /* The messages are drawn first, so the first field at fault is marked by the time focus looks for it. */
      window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')?.focus());
      return;
    }
    busyRef.current = true;
    setBusy(true);
    const details: GiftCardDetails = { from_first_name: form.from_first_name.trim(), from_last_name: form.from_last_name.trim(), from_email: form.from_email.trim(), from_number: form.from_number.trim(), to_first_name: form.to_first_name.trim(), to_last_name: form.to_last_name.trim(), to_email: form.to_email.trim(), occasion: String(form.occasion || '').trim(), message: String(form.message || '').trim() };
    try {
      const edit: GiftCardEdit = sent ? { expire_date: form.expire_date } : { ...details, scheduled_date: form.scheduled_date || null, expire_date: form.expire_date };
      const result = creating ? await giftCardsApi.create({ ...details, price: Number(form.price), scheduled_date: form.scheduled_date || null, payment_reference: form.payment_reference.trim() }) : await giftCardsApi.edit(Number(id), edit);
      await queryClient.invalidateQueries({ queryKey: giftCardKeys.all });
      toast.success(creating ? 'Gift card created' : 'Gift card saved', creating ? 'The card was issued. No message was sent now.' : 'The permitted details and expiry were updated.');
      leaving.current = true;
      navigate(`/marketing/gift-cards/${result.id}`);
    } catch (error) { toast.error(creating ? 'Could not create the gift card' : 'Could not save the gift card', messageOf(error)); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const sent = Boolean(record.data?.sent_at);
  const currentExpiry = record.data?.expire_date || expiryDay(today());
  const expiryMinimum = [currentExpiry, record.data?.created ? expiryDay(record.data.created) : '', nextDay(today())].sort().at(-1) || currentExpiry;
  const input = (key: keyof Form, label: string, max: number, type = 'text') => <Field label={label} required error={errors[key]}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} className={inputClassName} type={type} value={String(form[key] || '')} maxLength={max} aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => set(key, event.target.value)} />}</Field>;
  return <>
    <PageHead title={creating ? 'Add gift card' : `Edit gift card #${id}`} subtitle={creating ? 'Issue one externally paid gift card using the new app’s sender, recipient and delivery details.' : sent ? 'This card has been sent. Its expiry can be extended.' : 'Update the gift details and delivery date, or extend its expiry.'}
      crumbs={[{ label: 'Marketing' }, { label: 'Gift cards', to: '/marketing/gift-cards' }, { label: creating ? 'Add' : 'Edit' }]} />
    <IdentityAccessBar />
    <form ref={formRef} onSubmit={(event) => void submit(event)} noValidate className={styles.formLayout}>
      <div className={styles.stack}>
        {!sent ? <>
          <Card title="Recipient details" description="The person who will use the gift card.">
            <div className={styles.grid}>{fields.slice(0, 3).map((f) => <div key={f.key}>{input(f.key, f.label, f.max, f.email ? 'email' : 'text')}</div>)}</div>
          </Card>
          <Card title="Sender details" description="Match these to the externally settled payment.">
            <div className={styles.grid}>{fields.slice(3).map((f) => <div key={f.key}>{input(f.key, f.label, f.max, f.email ? 'email' : 'text')}</div>)}
              <Field label="Sender’s mobile number" required error={errors.from_number} hint="10-digit Australian mobile number">
                {({ id: inputId, describedBy, invalid }) => <input id={inputId} className={inputClassName} type="tel" inputMode="tel" value={form.from_number} maxLength={10}
                  aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => set('from_number', event.target.value.replace(/\D/g, '').slice(0, 10))} />}
              </Field>
            </div>
          </Card>
          <Card title="Gift message" description="The occasion and message appear with the card.">
            <div className={styles.grid}>
              <Field label="Occasion" error={errors.occasion}>{({ id: inputId, describedBy, invalid }) => <select id={inputId} className={selectClassName} value={String(form.occasion || '')}
                aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => set('occasion', event.target.value)}>
                <option value="">No occasion</option>{form.occasion && !occasions.includes(form.occasion) ? <option value={form.occasion}>{form.occasion}</option> : null}
                {occasions.map((occasion) => <option key={occasion} value={occasion}>{occasion}</option>)}
              </select>}</Field>
              <Field label="Personal message" error={errors.message} hint={`${String(form.message || '').length} of 500 characters`}>{({ id: inputId, describedBy, invalid }) => <textarea id={inputId} className={textareaClassName} value={String(form.message || '')}
                maxLength={500} rows={4} aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => set('message', event.target.value)} />}</Field>
            </div>
          </Card>
        </> : null}
        <Card title={creating ? 'Value and delivery' : 'Delivery and expiry'} description={creating ? 'A settled external payment reference is required. The card expires after three Sydney calendar years.' : 'Expiry may only move later. A sent card’s delivery date stays fixed.'}>
          <div className={styles.stack}>
          {creating ? <div className={styles.grid}>
            <Field label="Value (AUD)" required error={errors.price}>{({ id: inputId, describedBy, invalid }) => <input id={inputId} className={inputClassName} type="text" inputMode="decimal" value={form.price} maxLength={8}
              aria-describedby={describedBy} aria-invalid={invalid} onChange={(event) => set('price', event.target.value.replace(/[^\d.]/g, '').slice(0, 8))} />}</Field>
            {input('payment_reference', 'External payment reference', 194)}
          </div> : null}
          <div className={styles.grid}>
            {!sent ? <GiftCardDateField label="Delivery date" value={form.scheduled_date} onChange={(value) => set('scheduled_date', value)}
              min={today()} max={creating ? currentExpiry : form.expire_date} error={errors.scheduled_date} hint="Leave blank for manual delivery. A future date is delivered by the existing scheduled sender." />
              : <p className={styles.readOnlyDate}>Delivery date: {record.data?.scheduled_date ? formatDay(record.data.scheduled_date) : 'Not scheduled'} (sent card)</p>}
            {creating ? <p className={styles.readOnlyDate}>Expiry date: {formatDay(currentExpiry)} (set automatically at issue)</p>
              : <GiftCardDateField label="Expiry date" value={form.expire_date} onChange={(value) => set('expire_date', value)}
                min={expiryMinimum} error={errors.expire_date} required hint="Only extensions are allowed; the value and balance stay unchanged." />}
          </div>
          </div>
        </Card>
      </div>
      <div className={styles.summaryColumn}>
        <Card title={creating ? 'Before you issue' : 'Before you save'}>
          <ul className={styles.summaryList}>
            <li>The gift card value and code cannot change after issue.</li>
            <li>No payment is charged and no message is sent by this admin action.</li>
            <li>Future delivery uses the existing scheduled sender on its chosen day.</li>
            <li>{sent ? 'This card has been sent, so only expiry can change.' : 'Sender and recipient details can change until the card is sent.'}</li>
          </ul>
          <div className={styles.saveBar}><Button type="button" variant="secondary" disabled={busy} onClick={() => navigate(creating ? '/marketing/gift-cards' : `/marketing/gift-cards/${id}`)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={busy}>{creating ? 'Create gift card' : 'Save details'}</Button></div>
        </Card>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your gift card changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
