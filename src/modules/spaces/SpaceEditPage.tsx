import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useBlocker, useLocation, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ImagePlus, MapPin, Plus, Save, Star, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Field, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { ApiError, messageOf } from '@/lib/http';
import { SPACE_STATUS, spaceKeys, spacesApi } from './api';
import type { SpaceEditData, SpaceForm, SpacePhoto } from './api';
import styles from './SpaceEdit.module.css';
import { GoogleAddressField } from './GoogleAddressField';
import { ManualAddressDialog } from './ManualAddressDialog';
import { ReviewChangesDialog } from './ReviewChangesDialog';
import { spaceChanges } from './reviewChanges';
import type { SpaceChange } from './reviewChanges';
import { AsyncCheckboxPicker } from '@/modules/coupons/AsyncCheckboxPicker';

type Key = keyof SpaceForm;
type Errors = Partial<Record<Key | 'form' | 'reason', string>>;

/* Quick checks before the server's (the server decides, with the app's rules and words). */
const SAFE = /[<>]/;
function quickCheck(f: SpaceForm, published: boolean, d: SpaceEditData, allowBlankName = false): Errors {
  const e: Errors = {};
  const lim: [Key, string, number][] = [
    ['name', 'Space name', 100],
    ['shortdesc', 'Short description', 100],
    ['longdesc', 'Long description', 5000],
    ['address', 'Address', 255],
    ['flatNumber', 'Flat number', 100],
    ['streetNumber', 'Street number', 100],
    ['streetName', 'Street name', 100],
    ['streetType', 'Street type', 100],
    ['suburb', 'Suburb', 45],
    ['escape_proof', 'Fencing comment', 2000],
    ['accessinstructions', 'Access instructions', 2000],
    ['booking_instruction', 'Booking instructions', 2000],
    ['propertyotherpetsdetails', 'Pet details', 1000],
    ['propertypeopledetails', 'People details', 1000],
    ['suranimalsdetails', 'Surrounding animals details', 1000],
    ['surpeopledetails', 'Surrounding people details', 1000],
  ];
  const stored = d.values;
  for (const [k, label, max] of lim) {
    const v = String(f[k] ?? '');
    if (v === String(stored[k] ?? '')) continue; // an old value is never refused here
    if (v.trim().length > max) e[k] = `${label} cannot be longer than ${max} characters.`;
    else if (SAFE.test(v)) e[k] = `${label} cannot contain the < or > characters.`;
  }
  if (!f.name.trim() && !allowBlankName) e.name = 'Please enter a name for the space.';
  if (f.postcode && !/^[0-9]{4}$/.test(f.postcode.trim())) e.postcode = 'Please enter a valid 4-digit Australian postcode.';
  if ((f.latitude === null) !== (f.longitude === null)) e.latitude = 'Enter both latitude and longitude, or neither.';
  if (f.hourrate !== null && (!Number.isInteger(f.hourrate) || f.hourrate < 0 || f.hourrate > 9999)) e.hourrate = 'Price per hour must be a whole dollar amount from 0 to 9999.';
  if (f.accessinstructions.trim() && f.accessinstructions.trim().length < 6 && f.accessinstructions !== stored.accessinstructions) e.accessinstructions = 'Access instructions must be at least 6 characters.';
  const photosChanged = JSON.stringify(f.photos.map((p) => p.main)) !== JSON.stringify(stored.photos.map((p) => p.main));
  if (published && photosChanged && f.photos.length < d.rules.photo_min) e.photos = `Please keep at least ${d.rules.photo_min} property photos on a published space.`;
  return e;
}

const num = (v: string) => (v.trim() === '' ? null : Number(v));

function YesNo({ label, value, onChange, disabled }: { label: string; value: 0 | 1 | null; onChange: (v: 0 | 1) => void; disabled?: boolean }) {
  return (
    <fieldset className={styles.yesNo} disabled={disabled}>
      <legend>{label}</legend>
      {[1, 0].map((v) => (
        <label key={v} className={`${styles.pill} ${value === v ? styles.pillOn : ''}`}>
          <input type="radio" className="visually-hidden" checked={value === v} onChange={() => onChange(v as 0 | 1)} />
          {v === 1 ? 'Yes' : 'No'}
        </label>
      ))}
      {value === null ? <span className={styles.unanswered}>Not answered</span> : null}
    </fieldset>
  );
}

function Checks<V extends string | number>({ legend, options, value, onChange, error, extra }: { legend: string; options: { value: V; label: string }[]; value: V[]; onChange: (v: V[]) => void; error?: string; extra?: ReactNode }) {
  return (
    <fieldset className={styles.checks} aria-invalid={Boolean(error) || undefined}>
      <legend>{legend}</legend>
      <div className={styles.chipRow}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <label key={String(o.value)} className={`${styles.chip} ${on ? styles.chipOn : ''}`}>
              <input type="checkbox" className="visually-hidden" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} />
              {o.label}
            </label>
          );
        })}
      </div>
      {extra}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** Editing a space the app's way; Save goes back to the space's page. */
export default function SpaceEditPage() {
  const { id: rawId } = useParams();
  return <SpaceFormPage key={rawId ?? 'new'} rawId={rawId} />;
}

/**
 * Keeps the draft, upload state and request identifier scoped to one space.
 *
 * @param props - The route identifier or an empty value for a new listing.
 * @returns The space editor.
 */
function SpaceFormPage({ rawId }: { rawId?: string }) {
  const creating = !rawId;
  const id = creating ? 0 : Number(rawId);
  const valid = creating || (Number.isInteger(id) && id > 0);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { can } = useAuth();
  const canEdit = can('spaces.edit');
  const data = useQuery({ queryKey: spaceKeys.edit(id), queryFn: ({ signal }) => creating ? spacesApi.newData(signal) : spacesApi.editData(id, signal), enabled: valid && canEdit, staleTime: 0 });
  const [ownerId, setOwnerId] = useState(0);
  const [acknowledge, setAcknowledge] = useState(false);
  const [form, setForm] = useState<SpaceForm | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [dirty, setDirty] = useState(false);
  const [reason, setReason] = useState('');
  const [uploading, setUploading] = useState<{ name: string; state: 'uploading' | 'failed'; message?: string }[]>([]);
  const [placing, setPlacing] = useState(false);
  const [manualAddressOpen, setManualAddressOpen] = useState(false);
  /* Save first shows what is about to change; the save itself happens on that popup's button. */
  const [reviewing, setReviewing] = useState(false);
  const leaving = useRef(false);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const createRequestId = useRef(crypto.randomUUID());

  useEffect(() => {
    if (data.data && !form) setForm(structuredClone(data.data.values));
  }, [data.data, form]);
  const name = form?.name || data.data?.values.name || (creating ? 'New space' : `Space ${id}`);
  useEffect(() => {
    document.title = `${creating ? 'Add' : 'Edit'} ${name} · Spaces · SniffSpace Admin`;
  }, [name, creating]);

  const { hash } = useLocation();
  useEffect(() => {
    if (hash.startsWith('#space-')) document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' });
  }, [hash]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  const save = useMutation({ mutationFn: async (body: SpaceForm & { reason?: string; isdraft?: boolean }) => creating ? await spacesApi.create({ ...body, owner_id: ownerId, isdraft: Boolean(body.isdraft), acknowledge, client_request_id: createRequestId.current }) : await spacesApi.save(id, body) });

  if (!valid) return <ErrorState error={new Error('That space does not exist.')} />;
  if (!canEdit) return <ErrorState error={new Error('Your role cannot edit spaces.')} />;
  if (data.error) return <ErrorState error={data.error} onRetry={() => void data.refetch()} />;
  if (!data.data || !form) return <PawLoader label="Loading the space…" />;
  const d = data.data;
  const published = !d.isdraft;
  const busy = save.isPending;

  const set = <K extends Key>(key: K, value: SpaceForm[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
    setDirty(true);
  };

  /* A select keeps an old stored value that is no longer a choice, labelled so. */
  const withStored = <V extends string | number>(options: { value: V; label: string }[], stored: V | null | '') =>
    stored === null || stored === '' || options.some((o) => String(o.value) === String(stored)) ? options : [{ value: stored as V, label: `${stored} (old value, kept until changed)` }, ...options];

  const text = (key: Key, label: string, max: number, opts: { area?: boolean; rows?: number; required?: boolean; hint?: string } = {}) => {
    const value = String(form[key] ?? '');
    return (
      <Field label={label} required={opts.required} hint={opts.hint ?? `${value.trim().length} of ${max} characters`} error={errors[key]}>
        {({ id: fid, describedBy, invalid }) =>
          opts.area ? (
            <textarea id={fid} className={textareaClassName} rows={opts.rows ?? 4} value={value} maxLength={Math.max(max, String(d.values[key] ?? '').length)} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(e) => set(key, e.target.value as never)} />
          ) : (
            <input id={fid} className={inputClassName} value={value} maxLength={Math.max(max, String(d.values[key] ?? '').length)} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(e) => set(key, e.target.value as never)} autoComplete="off" />
          )
        }
      </Field>
    );
  };
  const number = (key: Key, label: string, opts: { step?: string; min?: number; max?: number; hint?: string; prefix?: string } = {}) => (
    <Field label={label} hint={opts.hint} error={errors[key]}>
      {({ id: fid, describedBy, invalid }) => (
        <input
          id={fid}
          className={inputClassName}
          type="number"
          inputMode="decimal"
          step={opts.step ?? '1'}
          min={opts.min}
          max={opts.max}
          value={form[key] === null || form[key] === undefined ? '' : String(form[key])}
          disabled={busy}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => set(key, num(e.target.value) as never)}
        />
      )}
    </Field>
  );
  const select = (key: Key, label: string, options: { value: string | number; label: string }[], opts: { empty?: string; asNumber?: boolean } = {}) => (
    <Field label={label} error={errors[key]}>
      {({ id: fid, describedBy, invalid }) => (
        <select
          id={fid}
          className={selectClassName}
          value={form[key] === null || form[key] === undefined ? '' : String(form[key])}
          disabled={busy}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          onChange={(e) => set(key, (opts.asNumber ? num(e.target.value) : e.target.value) as never)}
        >
          <option value="">{opts.empty ?? 'Not set'}</option>
          {options.map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );

  /* ---------- photos ---------- */
  const movePhoto = (i: number, by: number) => {
    const next = [...form.photos];
    const [p] = next.splice(i, 1);
    if (!p) return;
    next.splice(i + by, 0, p);
    set('photos', next);
  };
  const upload = async (files: FileList | null) => {
    if (!files || !files.length) return;
    if (creating && !ownerId) { toast.error('Choose a host', 'Select the customer who owns this space before adding photos.'); return; }
    const list = Array.from(files);
    const room = d.rules.photo_max - form.photos.length;
    if (list.length > room) toast.error('Too many photos', `A space can have up to ${d.rules.photo_max} photos; ${room} more can be added.`);
    for (const file of list.slice(0, Math.max(0, room))) {
      setUploading((u) => [...u, { name: file.name, state: 'uploading' }]);
      try {
        const photo: SpacePhoto = creating ? await spacesApi.uploadNewPhoto(ownerId, file) : await spacesApi.uploadPhoto(id, file);
        setForm((f) => (f ? { ...f, photos: [...f.photos, photo] } : f));
        setDirty(true);
        setErrors((e) => ({ ...e, photos: undefined }));
        setUploading((u) => u.filter((x) => x.name !== file.name));
      } catch (error) {
        setUploading((u) => u.map((x) => (x.name === file.name ? { ...x, state: 'failed', message: messageOf(error) } : x)));
      }
    }
  };

  const placeFromPostcode = async () => {
    if (!/^[0-9]{4}$/.test(form.postcode.trim())) {
      setErrors((e) => ({ ...e, postcode: 'Enter the 4-digit postcode first.' }));
      return;
    }
    setPlacing(true);
    try {
      const p = await spacesApi.placeFromPostcode(form.postcode.trim(), form.suburb.trim());
      setForm((f) => (f ? { ...f, latitude: p.latitude, longitude: p.longitude } : f));
      setDirty(true);
      setErrors((e) => ({ ...e, latitude: undefined }));
      toast.success('Place set from the postcode', `${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)}${p.suburb ? ` (${p.suburb})` : ''}.`);
    } catch (error) {
      setErrors((e) => ({ ...e, postcode: messageOf(error) }));
    }
    setPlacing(false);
  };

  const backToView = () => {
    leaving.current = true;
    navigate(creating ? '/spaces' : `/spaces/${id}`, { replace: true });
  };

  const submit = async (event?: React.FormEvent, mode: 'draft' | 'publish' = 'publish', reviewed = false) => {
    event?.preventDefault();
    if (savingRef.current) return;
    const found = quickCheck(form, published || (creating && mode === 'publish'), d, creating && mode === 'draft');
    if (creating && !ownerId) found.form = 'Select a customer to host this space.';
    if (creating && mode === 'publish' && !acknowledge) found.form = 'Please accept the host waiver before publishing.';
    if (creating && mode === 'publish') {
      for (const key of ['address', 'suburb', 'state', 'postcode', 'shortdesc', 'longdesc', 'spacesize', 'fencing', 'fencingheight', 'hourrate', 'additional_price', 'timeperbooking'] as Key[]) {
        if (form[key] === '' || form[key] === null || form[key] === undefined) found[key] = 'Required before publishing.';
      }
      if (form.photos.length < d.rules.photo_min) found.photos = `Add at least ${d.rules.photo_min} property photos before publishing.`;
    }
    if (reason.trim().length > 500) found.reason = 'The reason can be up to 500 characters.';
    else if (SAFE.test(reason)) found.reason = 'The reason can’t contain < or >.';
    setErrors(found);
    if (Object.keys(found).length) {
      /* A change put back in the popup can leave a mistake behind: the form shows it, as always. */
      setReviewing(false);
      toast.error('Please check the form', Object.values(found)[0]);
      /* The messages are drawn first, so the first field at fault is marked by the time focus looks for it. */
      window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)')?.focus());
      return;
    }
    /* An existing space: what differs is shown first, and nothing is sent until it is confirmed there.
       With nothing different the save goes on as before and the server answers that nothing changed. */
    if (!creating && !reviewed && spaceChanges(d.values, form, d.options).length) {
      setReviewing(true);
      return;
    }
    savingRef.current = true;
    try {
      const result = await save.mutateAsync({ ...form, ...(reason.trim() ? { reason: reason.trim() } : {}), ...(creating ? { isdraft: mode === 'draft' } : {}) });
      void queryClient.invalidateQueries({ queryKey: spaceKeys.all });
      if ('id' in result) {
        toast.success(result.isdraft ? 'Space draft saved' : 'Space created', result.isdraft ? undefined : 'Set its calendar before bookings can start.');
        leaving.current = true;
        navigate(result.isdraft ? `/spaces/${result.id}/edit` : `/spaces/${result.id}?tab=calendar`, { replace: true });
      } else if (!result.changed) toast.info('Nothing to save', 'Nothing was different, so nothing was saved.');
      else
        toast.success(
          'Space saved',
          `${result.photos_removed ? `${result.photos_removed} removed photo file${result.photos_removed === 1 ? '' : 's'} deleted from storage. ` : ''}${result.warnings?.length ? `Some follow-up steps need a look: ${result.warnings.join(', ')}.` : ''}`.trim() || undefined,
        );
      if (!creating) backToView();
    } catch (error) {
      const field = error instanceof ApiError ? ((error.body as { data?: { field?: string } } | undefined)?.data?.field ?? null) : null;
      const key = field ? (field.split('.')[0] as Key) : null;
      if (key && key in form) setErrors({ [key]: messageOf(error) });
      else setErrors({ form: messageOf(error) });
      toast.error('Not saved', messageOf(error));
      /* Back to the form, exactly as typed, with the reason at its field. */
      setReviewing(false);
    } finally { savingRef.current = false; }
  };

  const changes = reviewing ? spaceChanges(d.values, form, d.options) : [];
  /**
   * Puts one change back to the stored value, on the form itself.
   *
   * @param change - The change chosen in the popup.
   * @returns Nothing.
   */
  const revert = (change: SpaceChange) => {
    setForm((f) => (f ? { ...f, ...Object.fromEntries(change.fields.map((key) => [key, structuredClone(d.values[key])])) } : f));
    setErrors((e) => ({ ...e, ...Object.fromEntries(change.fields.map((key) => [key, undefined])), form: undefined }));
    if (changes.length > 1) return;
    /* That was the last one: the form is the stored space again, so there is nothing to review or to lose. */
    setReviewing(false);
    if (!reason.trim()) setDirty(false);
  };

  const o = d.options;
  return (
    <>
      <PageHead
        title={creating ? 'Add space' : `Edit ${name}`}
        crumbs={creating ? [{ label: 'Operations' }, { label: 'Spaces', to: '/spaces' }, { label: 'Add' }] : [{ label: 'Operations' }, { label: 'Spaces', to: '/spaces' }, { label: name, to: `/spaces/${id}` }, { label: 'Edit' }]}
        subtitle={creating ? 'Create a space for a selected host using the same listing fields as the customer app.' : `Space ${d.id}${d.space_no ? ` · number ${d.space_no}` : ''}${d.host ? ` · host ${d.host.name}` : ''}`}
        aside={creating ? undefined : d.isdraft ? <Badge tone={SPACE_STATUS.draft.tone}>Draft</Badge> : <Badge tone="success">Published</Badge>}
      />
      <IdentityAccessBar />
      {errors.form ? (
        <p className={styles.formError} role="alert">
          {errors.form}
        </p>
      ) : null}
      <div className={styles.editorLayout}>
      <form ref={formRef} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        {creating ? <Card id="space-host" title="Host" description="Select the customer who owns this space. Search works while real details are hidden.">
          <AsyncCheckboxPicker kind="customers" label="Select customer" single source="space-owner" fetchOptions={spacesApi.ownerOptions} selected={ownerId ? [ownerId] : []} onChange={(ids) => { setOwnerId(ids.at(-1) || 0); setDirty(true); }} disabled={busy || form.photos.length > 0} />
          {form.photos.length > 0 ? <p className={styles.note}>The host is locked after a photo has been uploaded into their folder.</p> : null}
        </Card> : null}
        <Card id="space-listing" title="Listing" description="What guests read first.">
          <div className={styles.grid}>
            <div className={styles.full}>{text('name', 'Space name', 100, { required: true })}</div>
            <div className={styles.full}>{text('shortdesc', 'Short description', 100)}</div>
            <div className={styles.full}>{text('longdesc', 'Long description', 5000, { area: true, rows: 6 })}</div>
          </div>
        </Card>

        <Card id="space-address" title="Address" description="The address guests are sent, and where search shows the space.">
          <div className={styles.grid}>
            <div className={styles.full}><GoogleAddressField value={form.address} disabled={busy} error={errors.address}
              onType={(value) => { setForm((current) => current ? { ...current, address: value, flatNumber: '', streetNumber: '', streetName: '', streetType: '', country: 'AU', addresstype: 'other', suburb: '', state: '', postcode: '', latitude: null, longitude: null } : current); setDirty(true); setErrors((current) => ({ ...current, address: undefined, latitude: undefined })); }}
              onSelect={(place) => { setForm((current) => current ? { ...current, ...place } : current); setDirty(true); setErrors((current) => ({ ...current, address: undefined, postcode: undefined, latitude: undefined })); }} /></div>
            <div className={styles.full}><Button type="button" variant="secondary" onClick={() => setManualAddressOpen(true)} disabled={busy}>Enter address manually</Button></div>
            {text('suburb', 'Suburb', 45)}
            {select('state', 'State', o.state.map((s) => ({ value: s, label: s })), { empty: 'Choose a state' })}
            <Field label="Postcode" error={errors.postcode}>
              {({ id: fid, describedBy, invalid }) => (
                <input id={fid} className={inputClassName} inputMode="numeric" maxLength={4} value={form.postcode} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(e) => set('postcode', e.target.value)} />
              )}
            </Field>
            <div className={styles.placeRow}>
              {number('latitude', 'Latitude', { step: 'any', min: -90, max: 90 })}
              {number('longitude', 'Longitude', { step: 'any', min: -180, max: 180 })}
              <Button variant="secondary" icon={<MapPin size={16} aria-hidden="true" />} onClick={() => void placeFromPostcode()} loading={placing} disabled={busy}>
                Place from postcode
              </Button>
            </div>
          </div>
          <p className={styles.note}>If you change the address, set the place too, so search shows the space in the right spot.</p>
        </Card>

        <Card id="space-property" title="Property details">
          <div className={styles.grid}>
            {number('spacesize', 'Size', { step: 'any', min: 0 })}
            {select('spacesizeunit', 'Size unit', withStored(o.spacesizeunit, d.values.spacesizeunit))}
            {select('fencing', 'Fencing', withStored(o.fencing.map((v) => ({ value: v, label: v })), d.values.fencing))}
            {select('fencingtype', 'Fence type', withStored(o.fencingtype.map((v) => ({ value: v, label: v })), d.values.fencingtype))}
            {select('fencingheight', 'Fence height', withStored(o.fenceheight, d.values.fencingheight), { asNumber: true })}
            <div className={styles.full}>{text('escape_proof', 'Fencing comment', 2000, { area: true, rows: 2 })}</div>
            <div className={styles.full}>
              <Checks legend="Dog sizes welcome" options={o.dog_size} value={form.dog_size} onChange={(v) => set('dog_size', v)} error={errors.dog_size} />
            </div>
            <div className={styles.full}>
              <Checks legend="Activities" options={o.activities} value={form.activities} onChange={(v) => set('activities', v)} error={errors.activities} />
            </div>
            <div className={styles.full}>
              <Checks legend="Amenities" options={o.amenities} value={form.amenities} onChange={(v) => set('amenities', v)} error={errors.amenities} />
            </div>
            <div className={styles.full}>
              <Checks legend="Things to consider" options={o.thingstoconsider} value={form.thingstoconsider} onChange={(v) => set('thingstoconsider', v)} error={errors.thingstoconsider} />
            </div>
          </div>
        </Card>

        <Card id="space-animals" title="People and animals" description="What a guest may meet on and around the property.">
          <div className={styles.grid}>
            <YesNo label="Other pets on the property" value={form.propertyotherpets} onChange={(v) => set('propertyotherpets', v)} disabled={busy} />
            <YesNo label="Pets visible to visitors" value={form.propertyotherpetsvisibility} onChange={(v) => set('propertyotherpetsvisibility', v)} disabled={busy} />
            <div className={styles.full}>{text('propertyotherpetsdetails', 'Pet details', 1000, { area: true, rows: 2 })}</div>
            <YesNo label="People on the property" value={form.propertypeople} onChange={(v) => set('propertypeople', v)} disabled={busy} />
            <YesNo label="People visible to visitors" value={form.propertypeoplevisibility} onChange={(v) => set('propertypeoplevisibility', v)} disabled={busy} />
            <div className={styles.full}>{text('propertypeopledetails', 'People details', 1000, { area: true, rows: 2 })}</div>
            <YesNo label="Animals around the property" value={form.suranimals} onChange={(v) => set('suranimals', v)} disabled={busy} />
            <div className={styles.full}>{text('suranimalsdetails', 'Surrounding animals details', 1000, { area: true, rows: 2 })}</div>
            <YesNo label="People around the property" value={form.surpeople} onChange={(v) => set('surpeople', v)} disabled={busy} />
            <div className={styles.full}>{text('surpeopledetails', 'Surrounding people details', 1000, { area: true, rows: 2 })}</div>
          </div>
        </Card>

        <Card id="space-pricing" title="Booking and pricing">
          <div className={styles.grid}>
            {number('hourrate', 'Price per hour ($, whole dollars)', { min: 0, max: 9999 })}
            {number('additional_price', 'Price per extra dog ($)', { step: '0.01', min: 0, max: 9999 })}
            {number('maxdogs', 'Max dogs per booking', { min: d.rules.max_dogs_min, max: 99, hint: `At least ${d.rules.max_dogs_min}` })}
            {select('timeperbooking', 'Max time per booking', withStored(o.timeperbooking, d.values.timeperbooking))}
            {select('gap_between_bookings', 'Time between two bookings', withStored(o.gap_between_bookings, d.values.gap_between_bookings), { asNumber: true })}
            <YesNo label="Contactless entry" value={form.contactlessentry} onChange={(v) => set('contactlessentry', v)} disabled={busy} />
            <YesNo label="Host wants notice before a booking" value={form.host_notification} onChange={(v) => set('host_notification', v)} disabled={busy} />
            {form.host_notification === 1 ? number('advance_booking_hours', 'Book at least (hours ahead)', { min: 0, max: 24 }) : null}
          </div>
        </Card>

        <Card id="space-rules" title="Instructions and rules">
          <div className={styles.grid}>
            <div className={styles.full}>{text('accessinstructions', 'Access instructions', 2000, { area: true, rows: 3 })}</div>
            <div className={styles.full}>{text('booking_instruction', 'Booking instructions', 2000, { area: true, rows: 3 })}</div>
            <fieldset className={`${styles.full} ${styles.rules}`}>
              <legend>Space rules ({form.space_rules.length} of 30)</legend>
              {form.space_rules.map((rule, i) => (
                <div key={i} className={styles.ruleRow}>
                  <label className="visually-hidden" htmlFor={`rule-${i}`}>
                    Rule {i + 1}
                  </label>
                  <input
                    id={`rule-${i}`}
                    className={inputClassName}
                    value={rule}
                    maxLength={140}
                    disabled={busy}
                    onChange={(e) => set('space_rules', form.space_rules.map((r, j) => (j === i ? e.target.value : r)))}
                  />
                  <Button variant="ghost" size="sm" icon={<X size={14} aria-hidden="true" />} onClick={() => set('space_rules', form.space_rules.filter((_, j) => j !== i))} aria-label={`Remove rule ${i + 1}`} disabled={busy}>
                    Remove
                  </Button>
                </div>
              ))}
              {errors.space_rules ? (
                <p className={styles.error} role="alert">
                  {errors.space_rules}
                </p>
              ) : null}
              <Button variant="secondary" size="sm" icon={<Plus size={14} aria-hidden="true" />} disabled={busy || form.space_rules.length >= 30} onClick={() => set('space_rules', [...form.space_rules, ''])}>
                Add a rule
              </Button>
            </fieldset>
          </div>
        </Card>

        <Card id="space-photos" title={`Photos (${form.photos.length} of ${d.rules.photo_max})`} description={`The first photo is the cover. ${published ? `A published space keeps at least ${d.rules.photo_min}.` : ''} New photos are added when you save.`}>
          {errors.photos ? (
            <p className={styles.error} role="alert">
              {errors.photos}
            </p>
          ) : null}
          <ul className={styles.photos}>
            {form.photos.map((p, i) => (
              <li key={p.main} className={styles.photo}>
                <img src={p.thumb || p.main} alt={i === 0 ? `Cover photo of ${form.name || 'the space'}` : `Space photo ${i + 1}`} loading="lazy" />
                {i === 0 ? (
                  <span className={styles.cover}>
                    <Star size={12} aria-hidden="true" /> Cover
                  </span>
                ) : null}
                <div className={styles.photoActions}>
                  <Button size="sm" variant="ghost" icon={<ArrowLeft size={14} aria-hidden="true" />} disabled={busy || i === 0} onClick={() => movePhoto(i, -1)} aria-label={`Move photo ${i + 1} earlier`} />
                  <Button size="sm" variant="ghost" icon={<ArrowRight size={14} aria-hidden="true" />} disabled={busy || i === form.photos.length - 1} onClick={() => movePhoto(i, 1)} aria-label={`Move photo ${i + 1} later`} />
                  {i > 0 ? (
                    <Button size="sm" variant="ghost" icon={<Star size={14} aria-hidden="true" />} disabled={busy} onClick={() => set('photos', [p, ...form.photos.filter((_, j) => j !== i)])} aria-label={`Make photo ${i + 1} the cover`} />
                  ) : null}
                  <Button size="sm" variant="ghost" icon={<Trash2 size={14} aria-hidden="true" />} disabled={busy} onClick={() => set('photos', form.photos.filter((_, j) => j !== i))} aria-label={`Remove photo ${i + 1}`} />
                </div>
              </li>
            ))}
            {uploading.map((u) => (
              <li key={u.name} className={`${styles.photo} ${styles.photoPending}`}>
                <span>{u.state === 'uploading' ? `Uploading ${u.name}…` : `${u.name}: ${u.message}`}</span>
                {u.state === 'failed' ? (
                  <Button size="sm" variant="ghost" onClick={() => setUploading((x) => x.filter((y) => y.name !== u.name))}>
                    Dismiss
                  </Button>
                ) : null}
              </li>
            ))}
            {form.photos.length < d.rules.photo_max ? (
              <li className={`${styles.photo} ${styles.addPhoto}`}>
                <label>
                  <ImagePlus size={22} aria-hidden="true" />
                  <span>Add photos</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="visually-hidden" disabled={busy} onChange={(e) => void upload(e.target.files).finally(() => (e.target.value = ''))} />
                </label>
              </li>
            ) : null}
          </ul>
        </Card>

        <Card id="space-note" title="Edit note" description="Kept in the space’s log with your name. Nothing is sent to the host.">
          <Field label="Reason (optional)" hint={`${reason.trim().length} of 500 characters`} error={errors.reason}>
            {({ id: fid, describedBy, invalid }) => (
              <textarea id={fid} className={textareaClassName} rows={2} value={reason} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(e) => setReason(e.target.value)} />
            )}
          </Field>
        </Card>

        {creating ? <Card id="space-publish" title="Before publishing" description="A published space needs complete details, property photos and a calendar before it can take bookings.">
          <label className={styles.waiver}><input type="checkbox" checked={acknowledge} disabled={busy} onChange={(event) => { setAcknowledge(event.target.checked); setDirty(true); }} />I confirm that the host has accepted the space waiver.</label>
        </Card> : null}
        <div className={styles.stickyFooter}>
          <span className="text-muted">{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
          <Button type="button" onClick={() => navigate(creating ? '/spaces' : `/spaces/${id}`)} disabled={busy}>
            Cancel
          </Button>
          {creating ? <Button type="button" variant="secondary" onClick={() => void submit(undefined, 'draft')} disabled={busy || uploading.some((u) => u.state === 'uploading')}>Save draft</Button> : null}
          <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={busy} disabled={uploading.some((u) => u.state === 'uploading')}>
            {creating ? 'Create space' : 'Save'}
          </Button>
        </div>
      </form>
      </div>
      <ReviewChangesDialog open={reviewing && changes.length > 0} changes={changes} busy={busy} onConfirm={() => void submit(undefined, 'publish', true)} onClose={() => setReviewing(false)} onRevert={revert} />
      <ManualAddressDialog open={manualAddressOpen} streetTypes={d.options.streetTypes} onClose={() => setManualAddressOpen(false)} onApply={(place) => { setForm((current) => current ? { ...current, ...place } : current); setDirty(true); setErrors((current) => ({ ...current, address: undefined, postcode: undefined, latitude: undefined })); }} />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Leave without saving?"
        message="Your changes to this space will be lost. Photos you uploaded are not added to it."
        confirmLabel="Leave"
        tone="danger"
        onCancel={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />
    </>
  );
}
