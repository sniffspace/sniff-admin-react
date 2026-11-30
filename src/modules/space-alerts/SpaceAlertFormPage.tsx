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
import { messageOf } from '@/lib/http';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';
import { GoogleAddressField } from '@/modules/spaces/GoogleAddressField';
import { ManualAddressDialog } from '@/modules/spaces/ManualAddressDialog';
import { alertApi, alertKeys } from './api';
import type { SpaceAlertForm } from './api';
import styles from './SpaceAlerts.module.css';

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
  const [error, setError] = useState('');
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
  const set = <K extends keyof SpaceAlertForm>(key: K, value: SpaceAlertForm[K]) => { setForm((old) => ({ ...old, [key]: value })); setError(''); setDirty(true); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    if (!edit && !form.user_id) { setError('Please select a customer.'); return; }
    if (form.alert_name.trim().length < 3) { setError('Please enter an alert name of at least 3 characters.'); return; }
    if (!form.alert_address.trim()) { setError('Please enter a suburb or postcode.'); return; }
    if (!Number.isInteger(form.postcode_distance) || form.postcode_distance < 1 || form.postcode_distance > 999) { setError('Choose a whole number of kilometres from 1 to 999.'); return; }
    inFlight.current = true; setBusy(true);
    try {
      const result = edit ? await alertApi.edit(id!, form) : await alertApi.create(form);
      await cache.invalidateQueries({ queryKey: alertKeys.all });
      toast.success(edit ? 'Space alert updated' : 'Space alert created');
      leaving.current = true;
      navigate(`/marketing/space-alerts/${result.id}`);
    } catch (cause) { setError(messageOf(cause)); toast.error('Could not save the alert', messageOf(cause)); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <>
    <PageHead title={edit ? 'Edit space alert' : 'Add space alert'} subtitle="The saved postcode and radius control future space matches." crumbs={[{ label: 'Marketing' }, { label: 'Space alerts', to: '/marketing/space-alerts' }, { label: edit ? `#${id}` : 'New' }]} />
    <IdentityAccessBar />
    <form onSubmit={save} className={styles.formLayout}>
      <div className={styles.stack}>
        <Card title="Customer" description="Choose the customer who owns this alert.">
          {edit ? <p><Link to={`/customers/${form.user_id}`}>{record.data?.owner_name} (#{form.user_id})</Link></p> : <AsyncCheckboxPicker kind="customers" label="Select customer" single source="space-alert-owner" fetchOptions={alertApi.ownerOptions} selected={form.user_id ? [form.user_id] : []} onChange={(ids) => set('user_id', ids.at(-1) || 0)} disabled={busy} />}
        </Card>
        <Card title="Alert and location" description="Search a Google address or enter a known Australian suburb or postcode. The server checks the stored postcode before saving.">
          <div className={styles.grid}>
            <Field label="Alert name" required hint={`${form.alert_name.length} of 255 characters`}>{({ id: fieldId }) => <input id={fieldId} className={inputClassName} maxLength={255} value={form.alert_name} onChange={(e) => set('alert_name', e.target.value)} />}</Field>
            <div className={styles.full}><GoogleAddressField value={form.alert_address} disabled={busy} onType={(value) => { setForm((old) => ({ ...old, alert_address: value, postcode: '', suburb: '', state: '', latitude: null, longitude: null })); setError(''); setDirty(true); }} onSelect={(place) => { setForm((old) => ({ ...old, alert_address: place.address, postcode: place.postcode, suburb: place.suburb, state: place.state, latitude: place.latitude, longitude: place.longitude })); setError(''); setDirty(true); }} /></div>
            <div className={styles.full}><Button type="button" variant="secondary" disabled={busy} onClick={() => setManualAddressOpen(true)}>Enter address manually</Button></div>
            <Field label="Postcode" hint="Filled by Google suggestions; enter four digits when using a suburb manually.">{({ id: fieldId }) => <input id={fieldId} className={inputClassName} inputMode="numeric" maxLength={4} value={form.postcode} onChange={(e) => set('postcode', e.target.value.replace(/\D/g, '').slice(0, 4))} />}</Field>
            <Field label="Radius (km)" required hint="Whole kilometres from 1 to 999.">{({ id: fieldId }) => <input id={fieldId} className={inputClassName} type="number" min={1} max={999} step={1} value={form.postcode_distance} onChange={(e) => set('postcode_distance', Number(e.target.value))} />}</Field>
            <Field label="Quick radius">{({ id: fieldId }) => <select id={fieldId} className={selectClassName} value={form.postcode_distance} onChange={(e) => set('postcode_distance', Number(e.target.value))}><option value={form.postcode_distance}>Current: {form.postcode_distance} km</option>{[30, 40, 50, 60, 70, 80, 90, 100].filter((n) => n !== form.postcode_distance).map((n) => <option key={n} value={n}>{n} km</option>)}</select>}</Field>
          </div>
        </Card>
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.actions}><Button type="button" variant="secondary" disabled={busy} onClick={() => navigate(edit ? `/marketing/space-alerts/${id}` : '/marketing/space-alerts')}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save alert</Button></div>
      </div>
      <Card title="How matching works"><p>The matching job checks spaces in the same postcode, then applies the radius when both locations have valid coordinates.</p><p>Saving here does not send an email, SMS or push message.</p></Card>
    </form>
    <ManualAddressDialog open={manualAddressOpen} onClose={() => setManualAddressOpen(false)} onApply={(place) => { setForm((old) => ({ ...old, alert_address: place.address, postcode: place.postcode, suburb: place.suburb, state: place.state, latitude: place.latitude, longitude: place.longitude })); setError(''); setDirty(true); }} />
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your space alert changes will be lost." confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
