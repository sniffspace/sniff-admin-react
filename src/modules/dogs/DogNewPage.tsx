import { useEffect, useRef, useState } from 'react';
import { useBlocker, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button, Card, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { siteToday } from '@/lib/day';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { PickerFilter } from '@/components/common/PickerFilter';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { dogKeys, dogsApi } from './api';
import { DogFormCards } from './DogForm';
import { REQUIRED_MESSAGES } from './dogRules';
import { checkDogForm, dogCreateBody, dogErrorField, emptyDogForm, showFirstError } from './dogFormModel';
import type { DogFormErrors, DogFormValues, SetDogValue } from './dogFormModel';
import styles from './DogEdit.module.css';

/**
 * The new-dog page: the same form as the edit page, for a chosen owner. The dog is created switched off, as a
 * draft; a chosen photo is added right after (the dog row is the important write, so a photo that fails is
 * reported as such and never turns the created dog into a failure).
 */
export default function DogNewPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const options = useQuery({ queryKey: dogKeys.options, queryFn: ({ signal }) => dogsApi.options(signal), enabled: can('dogs.edit') });
  const [values, setValues] = useState<DogFormValues>(emptyDogForm);
  const [ownerId, setOwnerId] = useState('');
  const [errors, setErrors] = useState<DogFormErrors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  // One create per press, even before the busy state reaches the screen (a double click must not make two dogs).
  const submitting = useRef(false);
  const leaving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const today = siteToday();
  const create = useMutation({ mutationFn: dogsApi.create });
  const dirty = Boolean(ownerId) || Boolean(photo) || JSON.stringify(values) !== JSON.stringify(emptyDogForm());
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => { document.title = 'New dog draft · SniffSpace Admin'; }, []);

  if (!can('dogs.edit')) return <ErrorState error={new Error('Your role cannot add dogs.')} />;
  if (options.error) return <ErrorState error={options.error} onRetry={() => void options.refetch()} />;
  if (!options.data) return <PawLoader label="Loading dog fields…" />;
  const rules = options.data;

  const set: SetDogValue = (key, value) => {
    setValues((current) => ({ ...current, [key]: value }) as DogFormValues);
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (submitting.current) return;
    const found = checkDogForm(values, null, rules, today);
    const owner = Number(ownerId);
    if (!Number.isInteger(owner) || owner < 1) found.owner_id = REQUIRED_MESSAGES.owner_id;
    if (Object.keys(found).length) {
      setErrors(found);
      toast.error('Please check the highlighted fields.');
      showFirstError(formRef.current);
      return;
    }
    submitting.current = true;
    setBusy(true);
    let created: { id: number; dogid: number };
    try {
      created = await create.mutateAsync(dogCreateBody(values, owner));
    } catch (error) {
      const field = dogErrorField(error);
      setErrors(field ? { [field]: messageOf(error) } : {});
      toast.error('Dog draft was not created', messageOf(error));
      if (field) showFirstError(formRef.current);
      submitting.current = false;
      setBusy(false);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: dogKeys.all });
    leaving.current = true;
    if (!photo) {
      toast.success('Dog draft created, switched off. No message was sent.');
      navigate(`/dogs/${created.id}`);
      return;
    }
    try {
      await dogsApi.edit(created.id, { name: values.name.trim() }, photo);
      toast.success('Dog draft created with its photo, switched off. No message was sent.');
      navigate(`/dogs/${created.id}`);
    } catch (error) {
      toast.warning('Dog draft created, but the photo was not saved', `${messageOf(error)} You can add the photo on this page.`);
      navigate(`/dogs/${created.id}/edit`);
    }
  };

  return <>
    <PageHead title="New dog draft" subtitle="Choose an existing dog owner. The dog starts switched off and cannot be booked until it is switched on."
      crumbs={[{ label: 'Operations' }, { label: 'Dogs', to: '/dogs' }, { label: 'New draft' }]} />
    <form ref={formRef} className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <div className={styles.layout}>
        <div className={styles.main}>
          <DogFormCards values={values} original={null} errors={errors} options={rules} today={today} busy={busy} set={set}
            photo={{ current: null, file: photo, onChange: (file) => { setPhoto(file); setErrors((current) => ({ ...current, photo: undefined })); },
              onError: (message) => setErrors((current) => ({ ...current, photo: message ?? undefined })) }} />
        </div>
        <div className={styles.side}>
          <Card title="Owner" description="The customer this dog belongs to. Only an active dog owner account can be chosen.">
            <PickerFilter label="Dog owner" source="customers" required value={ownerId || undefined} error={errors.owner_id}
              placeholder="Name, email, mobile or ID"
              onChange={(value) => { setOwnerId(value ?? ''); setErrors((current) => ({ ...current, owner_id: undefined })); }} />
          </Card>
          <Card title="Status" description="A new dog starts switched off, as a draft.">
            <p className={styles.note}>Switch it on from its page once it is complete. Nothing is sent to the owner.</p>
          </Card>
        </div>
      </div>
      <div className={styles.footer}>
        <span>{dirty ? 'You have unsaved changes.' : 'No details entered yet.'}</span>
        <Button type="button" onClick={() => navigate('/dogs')} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="primary" icon={<Plus size={16} aria-hidden="true" />} loading={busy}>Create dog draft</Button>
      </div>
    </form>
    <ConfirmDialog open={blocker.state === 'blocked'} title="Leave without saving?" message="The details entered for this dog will be lost."
      confirmLabel="Leave" tone="danger" onCancel={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
  </>;
}
