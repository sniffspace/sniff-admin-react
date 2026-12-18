import { useEffect, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { Badge, Button, Card, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { siteToday } from '@/lib/day';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { IdentityAccessBar } from '@/modules/identity';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { dogKeys, dogStatus, dogsApi } from './api';
import type { DogEdit } from './api';
import { DogFormCards, DogStatusCard } from './DogForm';
import { checkDogForm, dogEditBody, dogErrorField, dogFieldChanged, dogFormValues, showFirstError } from './dogFormModel';
import type { DogFormErrors, DogFormValues, SetDogValue } from './dogFormModel';
import styles from './DogEdit.module.css';

/** The dog edit page: the shared dog form, the Status card and the owner, saved together in one save. */
export default function DogEditPage() {
  const id = Number(useParams().id);
  const valid = Number.isInteger(id) && id > 0;
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const record = useQuery({ queryKey: dogKeys.one(id), queryFn: ({ signal }) => dogsApi.one(id, signal), enabled: valid && can('dogs.edit') });
  const options = useQuery({ queryKey: dogKeys.options, queryFn: ({ signal }) => dogsApi.options(signal), enabled: can('dogs.edit') });
  const [values, setValues] = useState<DogFormValues | null>(null);
  const [original, setOriginal] = useState<DogFormValues | null>(null);
  const [errors, setErrors] = useState<DogFormErrors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  // Once the person picks a suspension it stays theirs; until then it follows a changed vaccination due date.
  const [suspensionChosen, setSuspensionChosen] = useState(false);
  const leaving = useRef(false);
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const today = siteToday();
  const save = useMutation({
    mutationFn: ({ body, file }: { body: Partial<DogEdit> & Pick<DogEdit, 'name'>; file: File | null }) => dogsApi.edit(id, body, file),
    onSuccess: result => {
      toast.success(result.changed ? 'Dog profile saved. No message was sent.' : 'Dog profile is already up to date.');
      // Keep Save and the form disabled until the refreshed record is ready to open.
      return queryClient.invalidateQueries({ queryKey: dogKeys.all });
    },
  });

  /* The form starts from the stored dog once, so a background refresh never overwrites what is being typed. */
  useEffect(() => {
    const dog = record.data?.dog;
    if (!dog || original) return;
    const start = dogFormValues(dog);
    setOriginal(start);
    setValues({ ...start, behaviourtraits: [...start.behaviourtraits], favouriteactivities: [...start.favouriteactivities] });
  }, [record.data, original]);
  useEffect(() => { document.title = `Edit ${record.data?.dog.name || 'dog'} · SniffSpace Admin`; }, [record.data?.dog.name]);

  const dirty = Boolean(photo) || Boolean(values && original && (Object.keys(values) as (keyof DogFormValues)[]).some((key) => dogFieldChanged(values, original, key)));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  if (!valid) return <ErrorState error={new Error('That dog does not exist.')} />;
  if (!can('dogs.edit')) return <ErrorState error={new Error('Your role cannot edit dogs.')} />;
  if (record.error || options.error) return <ErrorState error={record.error || options.error} onRetry={() => { void record.refetch(); void options.refetch(); }} />;
  if (!record.data || !values || !original || !options.data) return <PawLoader label="Loading the dog…" />;
  const dog = record.data.dog;
  const rules = options.data;
  const busy = save.isPending;
  const state = dogStatus(dog);
  const owner = dog.owner;

  const set: SetDogValue = (key, value) => {
    setValues((current) => {
      if (!current) return current;
      const next = { ...current, [key]: value } as DogFormValues;
      // A changed vaccination due date sets the suspension the way the server will (a passed date suspends),
      // unless the person chose one; the date back as stored brings the stored suspension back.
      if (key === 'vaccinationdate' && !suspensionChosen) {
        next.suspended = dogFieldChanged(next, original, 'vaccinationdate') ? Boolean(next.vaccinationdate) && next.vaccinationdate < today : original.suspended;
      }
      return next;
    });
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (submitting.current || busy) return;
    const found = checkDogForm(values, original, rules, today);
    if (Object.keys(found).length) {
      setErrors(found);
      toast.error('Please check the highlighted fields.');
      showFirstError(formRef.current);
      return;
    }
    // A second submit event can arrive before React renders the pending state.
    submitting.current = true;
    try {
      await save.mutateAsync({ body: dogEditBody(values, original), file: photo });
      leaving.current = true;
      navigate(`/dogs/${id}`);
    } catch (error) {
      submitting.current = false;
      const field = dogErrorField(error);
      setErrors(field ? { [field]: messageOf(error) } : {});
      toast.error('Dog profile was not saved', messageOf(error));
      if (field) showFirstError(formRef.current);
    }
  };

  return <>
    <PageHead title={`Edit ${dog.name}`} subtitle={`Dog #${dog.id}${dog.dogid ? ` · number ${dog.dogid}` : ''} · Owner #${owner.id}`}
      aside={<Badge tone={state.tone} dot>{state.label}</Badge>}
      crumbs={[{ label: 'Operations' }, { label: 'Dogs', to: '/dogs' }, { label: dog.name, to: `/dogs/${id}` }, { label: 'Edit' }]} />
    <IdentityAccessBar />
    <form ref={formRef} className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.layout}>
        <div className={styles.main}>
          <DogFormCards values={values} original={original} errors={errors} options={rules} today={today} busy={busy} set={set}
            photo={{ current: dog.photo_url, file: photo, onChange: (file) => { setPhoto(file); setErrors((current) => ({ ...current, photo: undefined })); },
              onError: (message) => setErrors((current) => ({ ...current, photo: message ?? undefined })) }} />
        </div>
        <div className={styles.side}>
          <DogStatusCard values={values} original={original} errors={errors} today={today} busy={busy} followsDate={!suspensionChosen}
            onActive={(active) => set('active', active)}
            onSuspended={(suspended) => { setSuspensionChosen(true); set('suspended', suspended); }} />
          <Card title="Owner and consent" description="The owner controls the waiver and publication of their dog.">
            <dl className={styles.facts}>
              <div><dt>Owner</dt><dd>{owner.missing ? `Owner #${owner.id} no longer exists` : <Link to={`/customers/${owner.id}`}>{owner.firstname}{owner.lastname ? ` ${owner.lastname}` : ''} · #{owner.id}</Link>}</dd></div>
              <div><dt>Waiver</dt><dd>{dog.dogwaiver ? 'Accepted by the owner' : 'Not accepted by the owner'}</dd></div>
              <div><dt>Profile</dt><dd>{dog.draft ? 'Draft' : 'Published'}</dd></div>
            </dl>
            <p className={styles.note}>Admins cannot accept the waiver for the owner.</p>
          </Card>
        </div>
      </div>
      <div className={styles.footer}>
        <span>{dirty ? 'You have unsaved changes.' : 'No changes yet.'}</span>
        <Button type="button" onClick={() => navigate(`/dogs/${id}`)} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" icon={<Save size={16} aria-hidden="true" />} loading={busy}>Save</Button>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="Your changes to this dog will be lost. The new photo has not been saved."
      confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
