import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { Timestamp } from '@/components/common/Timestamp';
import { ReadMore } from '@/components/common/ReadMore';
import { DogHistory } from './DogHistory';
import { DogPhoto } from './DogPhoto';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Power, PowerOff, Trash2 } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { Lightbox } from '@/components/common/Lightbox';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatDay } from '@/lib/format';
import { IdentityAccessBar, useIdentityAccess } from '@/modules/identity';
import { dogKeys, dogStatus, dogsApi } from './api';
import styles from './Dogs.module.css';

export default function DogDetailPage() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const logsOpen = params.get('tab') === 'logs';
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [photoAt, setPhotoAt] = useState<number | null>(null);
  const access = useIdentityAccess();
  const record = useQuery({ queryKey: dogKeys.one(id), queryFn: ({ signal }) => dogsApi.one(id, signal), enabled: Number.isInteger(id) && id > 0 });
  const change = useMutation({ mutationFn: (active: boolean) => dogsApi.status(id, active),
    onSuccess: () => { setConfirm(false); void queryClient.invalidateQueries({ queryKey: dogKeys.all }); toast.success('Dog status saved. No message was sent.'); },
    onError: (error) => toast.error(messageOf(error)),
  });
  const remove = useMutation({ mutationFn: () => dogsApi.remove(id),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: dogKeys.all }); toast.success('Dog deleted. No message was sent.'); navigate('/dogs'); },
    onError: (error) => toast.error(messageOf(error)),
  });
  const dog = record.data?.dog;
  useEffect(() => { document.title = `${dog?.name || 'Dog'} · SniffSpace Admin`; }, [dog?.name]);
  if (!Number.isInteger(id) || id < 1) return <ErrorState error={new Error('That dog does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!dog) return <PawLoader label="Loading the dog…" />;
  const show = access.revealed && record.data?.identity_revealed;
  const owner = dog.owner;
  const state = dogStatus(dog);
  const chips = (values: string[]) => values.length ? <span className={styles.chips}>{values.map((value) => <Badge key={value} tone="neutral">{value}</Badge>)}</span> : '—';
  const field = (label: string, value: ReactNode) => <div className={styles.fact} key={label}><dt>{label}</dt><dd>{value == null || value === '' ? '—' : value}</dd></div>;
  return <>
    <PageHead title={dog.name} subtitle={`Dog #${dog.id}${dog.dogid ? ` · number ${dog.dogid}` : ''} · Owner #${owner.id}`}
      crumbs={[{ label: 'Operations' }, { label: 'Dogs', to: '/dogs' }, { label: dog.name }]}
      aside={<Badge tone={state.tone} dot>{state.label}</Badge>}
      actions={<>
        {can('dogs.edit') ? <LinkButton to={`/dogs/${id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit dog</LinkButton> : null}
        {can('dogs.edit') ? <Button variant="secondary" icon={dog.active ? <PowerOff size={16} aria-hidden="true" /> : <Power size={16} aria-hidden="true" />}
          onClick={() => setConfirm(true)}>{dog.active ? 'Deactivate' : 'Activate'}</Button> : null}
        {can('dogs.delete') ? <Button variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDeleteOpen(true)}>Delete</Button> : null}
      </>} />
    <IdentityAccessBar />
    {record.data?.notice ? <p className={styles.notice} role="status">{record.data.notice}</p> : null}
    <nav aria-label="Dog sections" className={styles.recordNav}>
      <button type="button" aria-current={!logsOpen ? 'page' : undefined} onClick={() => setParams(prev => { const next = new URLSearchParams(prev); next.delete('tab'); return next; }, { replace: true })}>Overview</button>
      <button type="button" aria-current={logsOpen ? 'page' : undefined} onClick={() => setParams(prev => { const next = new URLSearchParams(prev); next.set('tab', 'logs'); return next; }, { replace: true })}>Activity logs</button>
    </nav>
    {logsOpen ? <DogHistory key={id} id={id} /> : <div className={styles.layout}><div className={styles.stack}>
    {/* Each card carries its title in the card's own header, as every other record does: a bare
        heading sat flush against the content with no gap (owner, 30 Nov 2026). The photo sits beside
        the facts instead of pushing them down. */}
    <Card title="Dog profile">
      <div className={styles.profileTop}>
      <DogPhoto src={dog.photo_url} name={dog.name} className={styles.profilePhoto} onOpen={() => setPhotoAt(0)} />
      <dl className={styles.facts}>
      {field('Dog number', dog.dogid)}{field('Breed', dog.breed)}{field('Gender', dog.gender ? `${dog.gender.charAt(0).toUpperCase()}${dog.gender.slice(1)}` : null)}{field('Birthdate', formatDay(dog.birthdate))}
      {field('Size', dog.size_label)}{field('Weight', dog.weight == null ? null : `${dog.weight} kg`)}
      {field('Energy level', dog.energylevel)}{field('Training level', dog.training_level)}
      {field('Desexed', dog.desexed ? 'Yes' : 'No')}{field('Socialised', dog.socialisation == null ? null : Number(dog.socialisation) === 1 ? 'Yes' : Number(dog.socialisation) === 0 ? 'No' : dog.socialisation)}
    </dl>
      </div>
      {dog.description ? <div className={styles.textBlock}><h3>About this dog</h3><ReadMore text={dog.description} /></div> : null}
      <div className={styles.textBlock}><h3>Behaviour traits</h3>{chips(dog.behaviourtraits)}</div>
      <div className={styles.textBlock}><h3>Favourite activities</h3>{chips(dog.favouriteactivities)}</div>
    </Card>
    </div><div className={styles.stack}>
    <Card title="Owner">{owner.missing ? <p className="text-muted">Owner #{owner.id} no longer exists.</p> : null}<p className={styles.ownerLine}>{owner.missing ? null : <Link to={`/customers/${owner.id}`}>{owner.firstname}{show || owner.identity === 'masked' ? ` ${owner.lastname || ''}` : ''} · #{owner.id}</Link>}</p><dl className={styles.facts}>
      <div className={styles.fact}><dt>Email</dt><dd><EmailLink value={owner.missing ? null : show || owner.identity === 'masked' ? owner.email || (owner.identity === 'missing' ? 'Not in the sign-in service' : null) : 'Hidden'} /></dd></div>
      <div className={styles.fact}><dt>Mobile</dt><dd><PhoneLink value={owner.missing ? null : show || owner.identity === 'masked' ? owner.mobile : 'Hidden'} /></dd></div>
    </dl></Card>
    <Card title="Vaccination and record"><dl className={styles.facts}>
      {field('Vaccination due', formatDay(dog.vaccinationdate))}
      {field('Vaccination suspension', dog.suspension_unknown ? 'Needs review' : dog.suspended ? 'Suspended' : dog.vaccination_expired ? 'Expired date; flag not yet updated' : 'Not suspended')}
      {field('Profile', dog.draft ? 'Draft' : 'Published')}{field('Waiver accepted', dog.dogwaiver ? 'Yes' : 'No')}
      {field('Waiver accepted at', <Timestamp value={dog.dogwaivertime} wall />)}{field('Created', <Timestamp value={dog.created} wall />)}{field('Updated', <Timestamp value={dog.updated} />)}
      {field('Average rating', dog.total_review ? dog.avg_rating.toFixed(1) : null)}{field('Reviews', dog.total_review)}
    </dl></Card>
    </div></div>}
    <ConfirmDialog open={confirm} title={dog.active ? 'Deactivate dog?' : 'Activate dog?'}
      message={dog.active ? 'This dog will no longer be available for new bookings. The change is blocked if an upcoming booking exists. No message will be sent.' : 'This dog will be available again if its vaccination is current. No message will be sent.'}
      confirmLabel={dog.active ? 'Deactivate' : 'Activate'} tone={dog.active ? 'danger' : 'default'} busy={change.isPending}
      onConfirm={() => change.mutate(!dog.active)} onCancel={() => setConfirm(false)} />
    <ConfirmDialog open={deleteOpen} title={`Delete ${dog.name}?`} message="This permanently removes the dog profile and its own photos. It is blocked if an upcoming booking exists. No message will be sent."
      confirmLabel="Delete dog" tone="danger" typeToConfirm="DELETE" busy={remove.isPending} onConfirm={() => remove.mutate()} onCancel={() => setDeleteOpen(false)} />
    <Lightbox images={dog.photo_url ? [dog.photo_url] : []} index={photoAt} title={dog.name} onIndex={setPhotoAt} onClose={() => setPhotoAt(null)} />
  </>;
}
