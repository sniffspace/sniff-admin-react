import { useEffect, useRef, useState } from 'react';
import { Button, Field, inputClassName, selectClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { GoogleAddressField } from './GoogleAddressField';
import { geocodeManualAddress } from './googleAddress';
import type { ManualAddress } from './googleAddress';
import styles from './SpaceEdit.module.css';

type Details = { flatNumber: string; streetNumber: string; streetName: string; streetType: string; suburb: string; state: string; postcode: string };
const EMPTY: Details = { flatNumber: '', streetNumber: '', streetName: '', streetType: '', suburb: '', state: '', postcode: '' };
const states = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const fields: { key: keyof Details; label: string; max: number; required?: boolean }[] = [
  { key: 'flatNumber', label: 'Flat number', max: 100 }, { key: 'streetNumber', label: 'Street number', max: 100, required: true },
  { key: 'streetName', label: 'Street name', max: 100, required: true }, { key: 'streetType', label: 'Street type', max: 100, required: true },
  { key: 'suburb', label: 'Suburb', max: 45, required: true }, { key: 'postcode', label: 'Postcode', max: 4, required: true },
];

export function ManualAddressDialog({ open, onClose, onApply, streetTypes = [] }: { open: boolean; onClose: () => void; onApply: (address: ManualAddress) => void; streetTypes?: string[] }) {
  const [form, setForm] = useState<Details>(EMPTY);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  useEffect(() => { if (open) { setForm(EMPTY); setSearch(''); setError(''); setWarning(''); } }, [open]);
  const set = (key: keyof Details, value: string) => { setForm((old) => ({ ...old, [key]: value })); setError(''); setWarning(''); };
  const apply = async () => {
    if (flight.current) return;
    for (const field of fields.filter((item) => item.required)) if (!form[field.key].trim()) { setError(`Please enter ${field.label.toLowerCase()}.`); return; }
    if (!states.includes(form.state)) { setError('Please select a state.'); return; }
    if (!/^\d{4}$/.test(form.postcode)) { setError('Please enter a valid 4-digit Australian postcode.'); return; }
    if (Object.values(form).some((value) => /[<>]/.test(value))) { setError('Address fields cannot contain < or >.'); return; }
    const street = [form.flatNumber, form.streetNumber, form.streetName, form.streetType].map((part) => part.trim()).filter(Boolean).join(' ');
    const address = [street, form.suburb.trim(), form.state, form.postcode, 'Australia'].join(', ');
    if (address.length > 255) { setError('The full address cannot be longer than 255 characters.'); return; }
    flight.current = true;
    setBusy(true);
    const position = await geocodeManualAddress(address, form.suburb.trim(), form.state, form.postcode);
    setBusy(false);
    flight.current = false;
    if (!position && !warning) { setWarning('Google could not place this address on the map. You may save it without a map pin; please check the address before continuing.'); return; }
    onApply({ address, suburb: form.suburb.trim(), state: form.state, postcode: form.postcode, latitude: position?.latitude ?? null, longitude: position?.longitude ?? null,
      flatNumber: form.flatNumber.trim(), streetNumber: form.streetNumber.trim(), streetName: form.streetName.trim(), streetType: form.streetType.trim(), country: 'AU', addresstype: 'other' });
    onClose();
  };
  return <Modal open={open} onClose={onClose} busy={busy} title="Add address" description="Search Google first, or enter every part of the Australian address." size="lg"
    footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="primary" onClick={() => void apply()} loading={busy}>Use address</Button></>}>
    <div className={styles.manualAddress}>
      <GoogleAddressField value={search} disabled={busy} onType={setSearch} onSelect={(place) => { onApply(place); onClose(); }} />
      <p className={styles.note}>If Google does not list the address, enter it below.</p>
      <div className={styles.grid}>
        {fields.map((field) => <Field key={field.key} label={field.label} required={field.required} hint={`${form[field.key].length} of ${field.max} characters`}>{({ id }) => field.key === 'streetType' && streetTypes.length ? <select id={id} className={selectClassName} value={form.streetType} onChange={(event) => set('streetType', event.target.value)}><option value="">Choose a street type</option>{streetTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select> : <input id={id} className={inputClassName} maxLength={field.max} inputMode={field.key === 'postcode' ? 'numeric' : 'text'} value={form[field.key]} onChange={(event) => set(field.key, field.key === 'postcode' ? event.target.value.replace(/\D/g, '').slice(0, 4) : event.target.value)} />}</Field>)}
        <Field label="State" required>{({ id }) => <select id={id} className={selectClassName} value={form.state} onChange={(event) => set('state', event.target.value)}><option value="">Choose a state</option>{states.map((state) => <option key={state} value={state}>{state}</option>)}</select>}</Field>
      </div>
      {error ? <p className={styles.formError} role="alert">{error}</p> : null}
      {warning ? <p className={styles.note} role="status">{warning}</p> : null}
    </div>
  </Modal>;
}
