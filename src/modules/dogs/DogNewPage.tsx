import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, PageHead, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { dogKeys, dogsApi } from './api';
import { PickerFilter } from '@/components/common/PickerFilter';
import { DogDateField } from './DogDateField';
import styles from './DogEdit.module.css';

type NewDog = { owner_id: string; name: string; birthdate: string; gender: string; vaccinationdate: string; size: string; breed: string; weight: string; description: string };
const initial: NewDog = { owner_id: '', name: '', birthdate: '', gender: '', vaccinationdate: '', size: '', breed: '', weight: '', description: '' };
export default function DogNewPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const options = useQuery({ queryKey: dogKeys.options, queryFn: ({ signal }) => dogsApi.options(signal), enabled: can('dogs.edit') });
  const submitting = useRef(false);
  const create = useMutation({ mutationFn: dogsApi.create });
  useEffect(() => { document.title = 'New dog draft · SniffSpace Admin'; }, []);
  if (!can('dogs.edit')) return <ErrorState error={new Error('Your role cannot add dogs.')} />;
  if (options.error) return <ErrorState error={options.error} onRetry={() => void options.refetch()} />;
  if (!options.data) return <PawLoader label="Loading dog fields…" />;
  const rules = options.data;
  const set = (key: keyof NewDog, value: string) => { setForm((f) => ({ ...f, [key]: value })); setError(''); };
  const text = (key: 'name' | 'breed', label: string, maxLength: number, required = false) => <Field label={label} required={required}>{({ id }) =>
    <input id={id} className={inputClassName} value={form[key]} maxLength={maxLength} onChange={(event) => set(key, event.target.value)} />}</Field>;
  const date = (key: 'birthdate' | 'vaccinationdate', label: string) =>
    <DogDateField label={label} required value={form[key]} onChange={(value) => set(key, value || '')} />;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    if (!Number.isInteger(Number(form.owner_id)) || Number(form.owner_id) < 1 || !form.name.trim() || !form.birthdate || !form.gender || !form.vaccinationdate || !form.size) {
      setError('Select an owner and enter the dog name, birthdate, gender, vaccination due date and size.'); return;
    }
    submitting.current = true;
    try {
      const result = await create.mutateAsync({ owner_id: Number(form.owner_id), name: form.name.trim(), birthdate: form.birthdate, gender: form.gender,
        vaccinationdate: form.vaccinationdate, size: Number(form.size), breed: form.breed.trim() || undefined,
        weight: form.weight === '' ? null : Number(form.weight), description: form.description.trim() || undefined });
      toast.success('Dog draft created, switched off. No message was sent.');
      void queryClient.invalidateQueries({ queryKey: dogKeys.all });
      navigate(`/dogs/${result.id}`);
    } catch (cause) { setError(messageOf(cause)); toast.error('Dog draft was not created', messageOf(cause)); }
    finally { submitting.current = false; }
  };
  return <>
    <PageHead title="New dog draft" subtitle="Choose an existing dog owner. The dog starts switched off and cannot be booked until it is switched on."
      crumbs={[{ label: 'Listings' }, { label: 'Dogs', to: '/dogs' }, { label: 'New draft' }]} />
    <form onSubmit={(event) => void submit(event)} noValidate>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <Card><h2>Dog and owner</h2><div className={styles.grid}>
        <PickerFilter label="Owner" source="customers" value={form.owner_id} onChange={(value) => set('owner_id', value ?? '')} />
        {text('name', 'Dog name', rules.limits.name, true)}{date('birthdate', 'Date of birth')}
        <Field label="Gender" required>{({ id }) => <select id={id} className={selectClassName} value={form.gender} onChange={(event) => set('gender', event.target.value)}>
          <option value="">Select</option>{rules.gender.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select>}</Field>
        {date('vaccinationdate', 'Vaccination due date')}
        <Field label="Size" required>{({ id }) => <select id={id} className={selectClassName} value={form.size} onChange={(event) => set('size', event.target.value)}>
          <option value="">Select</option>{rules.size.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select>}</Field>
        {text('breed', 'Breed', rules.limits.breed)}
        <Field label="Weight (kg)">{({ id }) => <input id={id} className={inputClassName} type="number" min={0} max={rules.limits.weight} step={1}
          value={form.weight} onChange={(event) => set('weight', event.target.value)} />}</Field>
      </div>
      <Field label="Description" hint={`${form.description.length} of ${rules.limits.description} characters`}>{({ id }) => <textarea id={id} className={textareaClassName}
        value={form.description} maxLength={rules.limits.description} rows={5} onChange={(event) => set('description', event.target.value)} />}</Field>
      </Card>
      <div className={styles.actions}><Button type="submit" variant="primary" loading={create.isPending}>Create dog draft</Button>
        <Button type="button" variant="secondary" disabled={create.isPending} onClick={() => navigate('/dogs')}>Cancel</Button></div>
    </form>
  </>;
}
