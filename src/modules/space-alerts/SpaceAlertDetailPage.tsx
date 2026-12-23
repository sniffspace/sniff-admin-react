import { useEffect, useState } from 'react';
import { Timestamp } from '@/components/common/Timestamp';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';

import { alertApi, alertKeys } from './api';
import styles from './SpaceAlerts.module.css';

export default function SpaceAlertDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const navigate = useNavigate();
  const cache = useQueryClient();
  const { can } = useAuth();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const record = useQuery({ queryKey: alertKeys.one(id), queryFn: ({ signal }) => alertApi.one(id, signal), enabled: Number.isInteger(id) && id > 0 });
  useEffect(() => { document.title = `Space alert #${rawId} · SniffSpace Admin`; }, [rawId]);
  if (!Number.isInteger(id) || id < 1) return <ErrorState error={new Error('That alert does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading space alert…" />;
  const alert = record.data;
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await alertApi.remove(id);
      await cache.invalidateQueries({ queryKey: alertKeys.all });
      toast.success('Space alert deleted', 'The customer will no longer receive matches for this alert.');
      navigate('/marketing/space-alerts');
    } catch (error) { toast.error('Could not delete the alert', messageOf(error)); setConfirm(false); }
    finally { setBusy(false); }
  };
  return <>
    <PageHead title={alert.alert_name} subtitle={`Space alert #${id}`} crumbs={[{ label: 'Marketing' }, { label: 'Space alerts', to: '/marketing/space-alerts' }, { label: `#${id}` }]}
      actions={can('alerts.edit') ? <>
        <LinkButton to={`/marketing/space-alerts/${id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>Edit</LinkButton>
        <Button type="button" variant="dangerQuiet" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirm(true)}>Delete</Button>
      </> : undefined} />
    <IdentityAccessBar />
    <Card title="Alert details" description="The matching job checks the postcode first, then this radius. Editing an alert does not send a notification."><dl className={styles.facts}>
      <div><dt>Customer</dt><dd><Link to={`/customers/${alert.user_id}`}>{alert.owner_name} (#{alert.user_id})</Link></dd></div>
      <div><dt>Customer email</dt><dd>{alert.owner_email || 'Unavailable'}</dd></div>
      <div><dt>Location</dt><dd>{alert.alert_address}</dd></div>
      <div><dt>Resolved place</dt><dd>{[alert.suburb, alert.state, alert.alert_postcode].filter(Boolean).join(', ')}</dd></div>
      <div><dt>Radius</dt><dd>{alert.postcode_distance === null ? 'No radius stored' : `${alert.postcode_distance} km`}</dd></div>
      <div><dt>Created</dt><dd>{alert.created_date ? <Timestamp value={alert.created_date} wall /> : '—'}</dd></div>
      <div><dt>Updated</dt><dd>{alert.updated_date ? <Timestamp value={alert.updated_date} wall /> : '—'}</dd></div>
    </dl></Card>
    <ConfirmDialog open={confirm} title="Delete space alert?" message={`Delete “${alert.alert_name}” for customer #${alert.user_id}? This cannot be undone.`} confirmLabel="Delete alert" tone="danger" typeToConfirm="DELETE" busy={busy} onConfirm={remove} onCancel={() => setConfirm(false)} />
  </>;
}
