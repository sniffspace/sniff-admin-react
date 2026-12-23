import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, PageHead, inputClassName, selectClassName } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { fieldOf, messageOf } from '@/lib/http';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';
import { GoogleAddressField } from '@/modules/spaces/GoogleAddressField';
import { ManualAddressDialog } from '@/modules/spaces/ManualAddressDialog';
import { alertApi, alertKeys } from './api';
import type { SpaceAlertForm } from './api';
import styles from './SpaceAlerts.module.css';

/* A validation message sits under its own field, every problem at once (owner, 3 Dec 2026). */
type AlertErrors = Partial<Record<'user_id' | 'alert_name' | 'alert_address' | 'postcode_distance', string>>;
const SHOWN: readonly string[] = ['user_id', 'alert_name', 'alert_address', 'postcode_distance'];

/**
 * Finds every problem in a space alert before it is sent.
 *
 * @param form - The values on the form.
 * @param edit - Whether an existing alert is being changed (its customer is fixed, so it is not asked for).
 * @returns One message per field at fault; empty when the alert can be sent.
 */
function problemsOf(form: SpaceAlertForm, edit: boolean): AlertErrors {
  const problems: AlertErrors = {};
  if (!edit && !form.user_id) problems.user_id = 'Please select a customer.';
  if (form.alert_name.trim().length < 3) problems.alert_name = 'Please enter an alert name of at least 3 characters.';
  if (!form.alert_address.trim()) problems.alert_address = 'Please enter a suburb or postcode.';
  if (!Number.isInteger(form.postcode_distance) || form.postcode_distance < 1 || form.postcode_distance > 999) problems.postcode_distance = 'Choose a whole number of kilometres from 1 to 999.';
  return problems;
}

const EMPTY: SpaceAlertForm = { alert_name: '', alert_address: '', postcode_distance: 60, postcode: '', suburb: '', state: '', latitude: null, longitude: null };
export default function SpaceAlertFormPage() {
  const { id: rawId } = useParams();
  const id = rawId ? Number(rawId) : null;
  const edit = id !== null;
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const [form, setForm] = useState<SpaceAlertForm>(EMPTY);
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<AlertErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const [manualAddressOpen, setManualAddressOpen] = useState(false);
  const inFlight = useRef(false);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  const record = useQuery({ queryKey: alertKeys.one(id || 0), queryFn: ({ signal }) => alertApi.one(id!, signal), enabled: edit && Number.isInteger(id) && id! > 0 });
  useEffect(() => {
    if (record.data && !ready) { const r = record.data; setForm({ user_id: r.user_id, alert_name: r.alert_name, alert_address: r.alert_address, postcode_distance: r.postcode_distance ?? 60, postcode: r.alert_postcode, suburb: r.suburb, state: r.state, latitude: r.latitude, longitude: r.longitude }); setReady(true); }
  }, [record.data, ready]);
  useEffect(() => { document.title = `${edit ? 'Edit' : 'Add'} space alert · SniffSpace Admin`; }, [edit]);
  if (!can('alerts.edit')) return <ErrorState error={new Error('Your role cannot change space alerts.')} />;
  if (edit && (!Number.isInteger(id) || id! < 1)) return <ErrorState error={new Error('That alert does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (edit && !record.data) return <PawLoader label="Loading space alert…" />;
  /* Takes one field's message down once that field is changed; the other messages stay. */
  const clear = (key: keyof AlertErrors) => setErrors((old) => { if (!old[key]) return old; const next = { ...old }; delete next[key]; return next; });
  const set = <K extends keyof SpaceAlertForm>(key: K, value: SpaceAlertForm[K]) => { setForm((old) => ({ ...old, [key]: value })); if (SHOWN.includes(key)) clear(key as keyof AlertErrors); setDirty(true); };
  /* The message is drawn first, so the field is marked by the time focus looks for it (a picker button carries data-invalid). */
  const focusFirstProblem = () => window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]')?.focus());
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const problems = problemsOf(form, edit);
    if (Object.keys(problems).length) { setErrors(problems); focusFirstProblem(); return; }
    inFlight.current = true; setBusy(true);
    try {
      const result = edit ? await alertApi.edit(id!, form) : await alertApi.create(form);
      await cache.invalidateQueries({ queryKey: alertKeys.all });
      toast.success(edit ? 'Space alert updated' : 'Space alert created');
      leaving.current = true;
      navigate(`/marketing/space-alerts/${result.id}`);
    } catch (cause) {
      /* The failure is a toast; when the server names a field this form shows, its words go under that field too. */
      const field = fieldOf(cause);
      if (field && SHOWN.includes(field)) { setErrors({ [field]: messageOf(cause) }); focusFirstProblem(); }
      toast.error('Could not save the alert', messageOf(cause));
    }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <>
    <PageHead title={edit ? 'Edit space alert' : 'Add space alert'} subtitle="The saved postcode and radius control future space matches." crumbs={[{ label: 'Marketing' }, { label: 'Space alerts', to: '/marketing/space-alerts' }, { label: edit ? `#${id}` : 'New' }]} />
    <IdentityAccessBar />
    <form ref={formRef} onSubmit={save} noValidate className={styles.formLayout}>
      <div className={styles.stack}>
        <Card title="Customer" description="Choose the customer who owns this alert.">
          {edit ? <p><Link to={`/customers/${form.user_id}`}>{record.data?.owner_name} (#{form.user_id})</Link></p> : <AsyncCheckboxPicker kind="customers" label="Select customer" single source="space-alert-owner" fetchOptions={alertApi.ownerOptions} selected={form.user_id ? [form.user_id] : []} onChange={(ids) => set('user_id', ids.at(-1) || 0)} disabled={busy} error={errors.user_id} />}
        </Card>
        <Card title="Alert and location" description="Search a Google address or enter a known Australian suburb or postcode. The server checks the stored postcode before saving.">
          <div className={styles.grid}>
            <Field label="Alert name" required error={errors.alert_name} hint={`${form.alert_name.length} of 255 characters`}>{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} maxLength={255} value={form.alert_name} onChange={(e) => set('alert_name', e.target.value)} />}</Field>
            <div className={styles.full}><GoogleAddressField value={form.alert_address} disabled={busy} error={errors.alert_address} onType={(value) => { setForm((old) => ({ ...old, alert_address: value, postcode: '', suburb: '', state: '', latitude: null, longitude: null })); clear('alert_address'); setDirty(true); }} onSelect={(place) => { setForm((old) => ({ ...old, alert_address: place.address, postcode: place.postcode, suburb: place.suburb, state: place.state, latitude: place.latitude, longitude: place.longitude })); clear('alert_address'); setDirty(true); }} /></div>
            <div className={styles.full}><Button type="button" variant="secondary" disabled={busy} onClick={() => setManualAddressOpen(true)}>Enter address manually</Button></div>
            <Field label="Postcode" hint="Filled by Google suggestions; enter four digits when using a suburb manually.">{({ id: fieldId }) => <input id={fieldId} className={inputClassName} inputMode="numeric" maxLength={4} value={form.postcode} onChange={(e) => set('postcode', e.target.value.replace(/\D/g, '').slice(0, 4))} />}</Field>
            <Field label="Radius (km)" required error={errors.postcode_distance} hint="Whole kilometres from 1 to 999.">{({ id: fieldId, describedBy, invalid }) => <input id={fieldId} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={inputClassName} type="number" min={1} max={999} step={1} value={form.postcode_distance} onChange={(e) => set('postcode_distance', Number(e.target.value))} />}</Field>
            <Field label="Quick radius">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.postcode_distance} onChange={(e) => set('postcode_distance', Number(e.target.value))}><option value={form.postcode_distance}>Current: {form.postcode_distance} km</option>{[30, 40, 50, 60, 70, 80, 90, 100].filter((n) => n !== form.postcode_distance).map((n) => <option key={n} value={n}>{n} km</option>)}</select>}</Field>
          </div>
        </Card>
        <Card title="How matching works" className={styles.words}><p>The matching job checks spaces in the same postcode, then applies the radius when both locations have valid coordinates.</p><p>Saving here does not send an email, SMS or push message.</p></Card>
        <div className={styles.saveBar}><Button type="button" variant="secondary" disabled={busy} onClick={() => navigate(edit ? `/marketing/space-alerts/${id}` : '/marketing/space-alerts')}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save alert</Button></div>
      </div>
    </form>
    <ManualAddressDialog open={manualAddressOpen} onClose={() => setManualAddressOpen(false)} onApply={(place) => { setForm((old) => ({ ...old, alert_address: place.address, postcode: place.postcode, suburb: place.suburb, state: place.state, latitude: place.latitude, longitude: place.longitude })); clear('alert_address'); setDirty(true); }} />
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your space alert changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
