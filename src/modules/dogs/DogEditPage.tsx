import { DogPhoto } from './DogPhoto';
import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Save, X } from 'lucide-react';
import { Badge, Button, Card, Field, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { IdentityAccessBar } from '@/modules/identity';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { dogKeys, dogsApi } from './api';
import type { Dog, DogEdit } from './api';
import { DogDateField } from './DogDateField';
import styles from './DogEdit.module.css';
import spaceStyles from '../spaces/SpaceEdit.module.css';

type Key = keyof DogEdit;
type Errors = Partial<Record<Key | 'form' | 'photo', string>>;
const date = (value: string | null) => value ? String(value).slice(0, 10) : null;
const fromDog = (dog: Dog): DogEdit => ({
  name: dog.name, breed: dog.breed || null, description: dog.description || null,
  birthdate: date(dog.birthdate), vaccinationdate: date(dog.vaccinationdate), gender: dog.gender,
  size: dog.size, weight: dog.weight, desexed: dog.desexed,
  socialisation: dog.socialisation != null && [0, 1].includes(Number(dog.socialisation)) ? Number(dog.socialisation) : null,
  energylevel: dog.energylevel, training_level: dog.training_level,
  behaviourtraits: dog.behaviourtraits, favouriteactivities: dog.favouriteactivities,
});
const namePattern = /^[A-Za-z0-9À-ÖØ-öø-ÿ'’. \-()/,"“”&!@`]+$/;
const breedPattern = /^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/;
const todaySydney = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const quickCheck = (form: DogEdit, original: DogEdit): Errors => {
  const errors: Errors = {};
  if (!form.name.trim()) errors.name = 'Please enter the dog name.';
  else if (form.name !== original.name && (form.name.length > 15 || !namePattern.test(form.name) || (form.name.match(/['’.-]/g) || []).length > 2)) errors.name = 'Dog name must be 1 to 15 characters using letters, numbers and common name punctuation.';
  if (form.breed !== original.breed && form.breed && (form.breed.length > 22 || !breedPattern.test(form.breed))) errors.breed = 'Breed must be up to 22 letters with spaces and simple punctuation.';
  if (form.description !== original.description && form.description && (form.description.length > 2000 || /[<>]/.test(form.description))) errors.description = 'Description can be up to 2000 characters and cannot contain < or >.';
  if (form.weight !== original.weight && form.weight != null && (!Number.isInteger(form.weight) || form.weight < 0 || form.weight > 200)) errors.weight = 'Weight must be a whole number from 0 to 200 kg.';
  if (form.birthdate !== original.birthdate && form.birthdate && form.birthdate > todaySydney()) errors.birthdate = 'Birthdate cannot be in the future.';
  return errors;
};

/** Spaces-style field layout using the dog's actual API record and API field options. */
export default function DogEditPage() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const record = useQuery({ queryKey: dogKeys.one(id), queryFn: ({ signal }) => dogsApi.one(id, signal), enabled: valid && can('dogs.edit') });
  const options = useQuery({ queryKey: dogKeys.options, queryFn: ({ signal }) => dogsApi.options(signal), enabled: can('dogs.edit') });
  const [form, setForm] = useState<DogEdit | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const leaving = useRef(false);
  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const original = record.data?.dog ? fromDog(record.data.dog) : null;
  const dirty = Boolean(photo) || Boolean(form && original && JSON.stringify(form) !== JSON.stringify(original));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => { if (original && !form) setForm(original); }, [original, form]);
  useEffect(() => { document.title = `Edit ${record.data?.dog.name || 'dog'} · SniffSpace Admin`; }, [record.data?.dog.name]);
  const save = useMutation({ mutationFn: ({ body, file }: { body: Partial<DogEdit> & Pick<DogEdit, 'name'>; file: File | null }) => dogsApi.edit(id, body, file) });
  if (!valid) return <ErrorState error={new Error('That dog does not exist.')} />;
  if (!can('dogs.edit')) return <ErrorState error={new Error('Your role cannot edit dogs.')} />;
  if (record.error || options.error) return <ErrorState error={record.error || options.error} onRetry={() => { void record.refetch(); void options.refetch(); }} />;
  if (!record.data || !form || !original || !options.data) return <PawLoader label="Loading the dog…" />;
  const dog = record.data.dog;
  const rules = options.data;
  const busy = save.isPending;
  const choosePhoto = (file: File | undefined) => {
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name) || /\.(?:php\d?|phtml|js|html?|svg|exe|bat|cmd|sh|ps1)\./i.test(file.name)) {
      setPhoto(null);
      setErrors((current) => ({ ...current, photo: 'Only JPG, PNG or WEBP images are allowed.' })); return;
    }
    if (file.size > 10 * 1024 * 1024 || !file.size) {
      setPhoto(null);
      setErrors((current) => ({ ...current, photo: 'Photo must be 10 MB or less.' })); return;
    }
    setPhoto(file);
    setErrors((current) => ({ ...current, photo: undefined, form: undefined }));
  };
  const set = <K extends Key>(key: K, value: DogEdit[K]) => { setForm((current) => current ? { ...current, [key]: value } : current); setErrors((current) => ({ ...current, [key]: undefined, form: undefined })); };
  const text = (key: 'name' | 'breed' | 'description' | 'energylevel' | 'training_level', label: string, max: number, area = false) => {
    const value = String(form[key] ?? '');
    const stored = String(original[key] ?? '');
    return <Field label={label} error={errors[key]} hint={`${value.length} of ${max} characters`} required={key === 'name'}>
      {({ id: fid, describedBy, invalid }) => area
        ? <textarea id={fid} className={textareaClassName} value={value} maxLength={Math.max(max, stored.length)} rows={5} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set(key, e.target.value)} />
        : <input id={fid} className={inputClassName} value={value} maxLength={Math.max(max, stored.length)} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set(key, e.target.value)} />}
    </Field>;
  };
  const select = (key: 'gender' | 'size' | 'socialisation' | 'energylevel' | 'training_level', label: string, choices: { value: string; label: string }[]) => {
    const value = form[key] == null ? '' : String(form[key]);
    const all = value && !choices.some((choice) => choice.value === value) ? [{ value, label: `${value} (stored value)` }, ...choices] : choices;
    return <Field label={label} error={errors[key]}>{({ id: fid, describedBy, invalid }) => <select id={fid} className={selectClassName} value={value} aria-describedby={describedBy} aria-invalid={invalid}
      onChange={(e) => set(key, (key === 'size' || key === 'socialisation' ? (e.target.value === '' ? null : Number(e.target.value)) : (e.target.value || null)) as never)}>
      <option value="">Not specified</option>{all.map((choice) => <option value={choice.value} key={choice.value}>{choice.label}</option>)}
    </select>}</Field>;
  };
  const dateField = (key: 'birthdate' | 'vaccinationdate', label: string) =>
    <DogDateField label={label} value={form[key]} error={errors[key]} onChange={(value) => set(key, value)} />;
  const multi = (key: 'behaviourtraits' | 'favouriteactivities', label: string, choices: string[]) => <fieldset className={spaceStyles.checks}>
    <legend>{label}</legend><div className={spaceStyles.chipRow}>{[...new Set([...choices, ...form[key]])].map((choice) => <label className={`${spaceStyles.chip} ${styles.dogChip} ${form[key].includes(choice) ? spaceStyles.chipOn : ''}`} key={choice}>
      <input type="checkbox" className="visually-hidden" checked={form[key].includes(choice)} onChange={(e) => set(key, e.target.checked ? [...form[key], choice] : form[key].filter((v) => v !== choice))} />{choice}
    </label>)}</div></fieldset>;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const issues = quickCheck(form, original);
    if (Object.keys(issues).length) { setErrors(issues); toast.error('Check the highlighted fields.'); return; }
    try {
      const changed = Object.fromEntries(Object.entries(form).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key as Key]))) as Partial<DogEdit>;
      await save.mutateAsync({ body: { ...changed, name: form.name }, file: photo });
      toast.success('Dog profile saved. No message was sent.');
      await queryClient.invalidateQueries({ queryKey: dogKeys.all });
      leaving.current = true;
      navigate(`/dogs/${id}`);
    } catch (error) { setErrors({ form: messageOf(error) }); toast.error('Dog profile was not saved', messageOf(error)); }
  };
  return <>
    <PageHead title={`Edit ${dog.name}`} subtitle={`Dog ${dog.id} · owner ${dog.owner.firstname}${dog.owner.lastname ? ` ${dog.owner.lastname}` : ''} · #${dog.owner.id}`}
      aside={dog.draft ? <Badge tone="neutral">Draft</Badge> : <Badge tone="success">Published</Badge>}
      crumbs={[{ label: 'Listings' }, { label: 'Dogs', to: '/dogs' }, { label: dog.name, to: `/dogs/${id}` }, { label: 'Edit' }]} />
    <IdentityAccessBar />
    {errors.form ? <p role="alert" className={spaceStyles.formError}>{errors.form}</p> : null}
    <form className={spaceStyles.form} onSubmit={(event) => void submit(event)} noValidate>
      <Card title="Dog profile" description="The details shown on this dog’s profile.">
        <div className={spaceStyles.grid}>
          <div className={spaceStyles.full}>{text('name', 'Dog name', rules.limits.name)}</div>
          {dateField('birthdate', 'Date of birth')}
          {select('gender', 'Gender', rules.gender)}
          {dateField('vaccinationdate', 'Vaccination due date')}
          {text('breed', 'Breed', rules.limits.breed)}
          {select('size', 'Size', rules.size.map((choice) => ({ value: String(choice.value), label: choice.label })))}
          <Field label="Weight (kg)" error={errors.weight}>{({ id: fid, describedBy, invalid }) => <input id={fid} className={inputClassName} type="number" min={0} max={rules.limits.weight} step={1}
            value={form.weight ?? ''} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => set('weight', e.target.value === '' ? null : Number(e.target.value))} />}</Field>
          {select('socialisation', 'Socialised', [{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }])}
          {select('energylevel', 'Energy level', rules.energy.map((value) => ({ value, label: value })))}
          {select('training_level', 'Training level', rules.training.map((value) => ({ value, label: value })))}
          <Field label="Desexed">{({ id: fid }) => <select id={fid} className={selectClassName} value={form.desexed ? '1' : '0'} disabled={busy} onChange={(e) => set('desexed', e.target.value === '1')}><option value="1">Yes</option><option value="0">No</option></select>}</Field>
        </div>
      </Card>
      <Card title="About this dog" description="Behaviour and activities shown with the profile.">
        <div className={styles.aboutFields}>
          {text('description', 'Description', rules.limits.description, true)}
          {multi('behaviourtraits', 'Behaviour traits', rules.behaviour)}
          {multi('favouriteactivities', 'Favourite activities', rules.activities)}
        </div>
      </Card>
      <Card title="Photo (one)" description="JPG, PNG or WEBP, up to 10 MB. The new photo is added when you save.">
        <ul className={spaceStyles.photos}>
          {preview || dog.photo_url ? <li className={spaceStyles.photo}>
            <DogPhoto src={preview || dog.photo_url} name={dog.name} />
            <span className={spaceStyles.cover}>{photo ? 'New photo' : 'Current photo'}</span>
            {photo ? <div className={spaceStyles.photoActions}><Button type="button" size="sm" variant="ghost" disabled={busy} icon={<X size={16} aria-hidden="true" />} onClick={() => setPhoto(null)}>Discard selection</Button></div> : null}
          </li> : <li className={`${spaceStyles.photo} ${spaceStyles.photoPending}`}><DogPhoto src={null} name={dog.name} /></li>}
          <li className={`${spaceStyles.photo} ${spaceStyles.addPhoto}`}>
            <label><ImagePlus size={22} aria-hidden="true" /><span>{photo || dog.photo_url ? 'Replace photo' : 'Add photo'}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" disabled={busy} onChange={(event) => { choosePhoto(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
          </li>
        </ul>
        {photo ? <p className={spaceStyles.note}>{photo.name} · Ready to save.</p> : null}
        {errors.photo ? <p role="alert" className={styles.error}>{errors.photo}</p> : null}
      </Card>
      <Card title="Owner and consent" description="The owner controls the waiver and publication of their dog.">
        <div className={styles.ownerFacts}>
          <p><strong>Owner</strong> {dog.owner.firstname}{dog.owner.lastname ? ` ${dog.owner.lastname}` : ''} · #{dog.owner.id}</p>
          <p><strong>Waiver</strong> {dog.dogwaiver ? 'Accepted by the owner' : 'Not accepted by the owner'}</p>
          <p><strong>Profile</strong> {dog.draft ? 'Draft' : 'Published'}</p>
        </div>
        <p className={spaceStyles.note}>Admins cannot accept the waiver for the owner. Activation is a separate action on the dog page.</p>
      </Card>
      <div className={spaceStyles.stickyFooter}>
        <span className="text-muted">{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
        <Button type="button" onClick={() => navigate(`/dogs/${id}`)} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={busy}>Save</Button>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your changes to this dog will be lost. The selected photo has not been saved."
      confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
