import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CircleCheck, Info } from 'lucide-react';
import { Button } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { PawLoader } from '@/components/common/PawLoader';
import { ErrorState } from '@/components/common/States';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatNumber } from '@/lib/format';
import { spaceKeys, spacesApi } from './api';
import styles from '@/components/common/DangerDialog.module.css';

const WORD = 'DELETE';
const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

export interface DeleteSpaceDialogProps {
  open: boolean;
  spaceId: number;
  name: string;
  onClose: () => void;
}

/**
 * Deleting a space the app's own way: refused while it has upcoming bookings,
 * every consequence spelt out first, typing DELETE confirms.
 */
export function DeleteSpaceDialog({ open, spaceId, name, onClose }: DeleteSpaceDialogProps) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const preview = useQuery({
    queryKey: spaceKeys.deletion(spaceId),
    queryFn: ({ signal }) => spacesApi.deletion(spaceId, signal),
    enabled: open,
    staleTime: 0,
  });
  useEffect(() => {
    if (open) setTyped('');
  }, [open]);

  const remove = useMutation({ mutationFn: () => spacesApi.remove(spaceId) });
  const p = preview.data;
  const matches = typed.trim() === WORD;

  const confirm = async () => {
    try {
      const result = await remove.mutateAsync();
      const follow = result.warnings.length ? ` Some follow-up steps need a look: ${result.warnings.join(', ')}.` : '';
      toast.success(`${name} is deleted`, `${result.photos_removed ? `${plural(result.photos_removed, 'photo')} removed from storage.` : 'No stored photos to remove.'}${follow}`);
      onClose();
      queryClient.removeQueries({ queryKey: spaceKeys.one(spaceId) });
      void queryClient.invalidateQueries({ queryKey: spaceKeys.all });
      navigate('/spaces', { replace: true });
    } catch (error) {
      toast.error('The space was not deleted', messageOf(error));
      void preview.refetch();
    }
  };

  return (
    <Modal
      open={open}
      title={`Delete ${name}?`}
      description="Read what happens before you confirm. This cannot be undone."
      onClose={onClose}
      busy={remove.isPending}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={remove.isPending} disabled={!p || !p.can_delete || !matches}>
            Delete space
          </Button>
        </>
      }
    >
      {preview.error ? <ErrorState error={preview.error} onRetry={() => void preview.refetch()} /> : null}
      {!p && !preview.error ? <PawLoader layout="section" label="Checking bookings…" /> : null}
      {p ? (
        <div className={styles.body}>
          {!p.can_delete ? (
            <div className={styles.blockers} role="alert">
              <p className={styles.blockersTitle}>
                <Ban size={18} aria-hidden="true" /> This space cannot be deleted yet
              </p>
              <p>
                It has {plural(p.upcoming_bookings, 'upcoming booking')}. Cancel {p.upcoming_bookings === 1 ? 'it' : 'them'} in Bookings, or wait until{' '}
                {p.upcoming_bookings === 1 ? 'it is' : 'they are'} completed, then come back. You can switch the space off in the meantime only once no booking is
                upcoming.
              </p>
            </div>
          ) : null}
          <div className={styles.steps}>
            <p className={styles.stepsTitle}>
              <Info size={16} aria-hidden="true" /> What happens
            </p>
            <ol>
              <li>The space disappears from the site and the app straight away, the same as when a host deletes it.</li>
              <li>
                {p.photos
                  ? `Its ${plural(p.photos, 'photo')} stored for the host are removed (photos from the old site are left as they are).`
                  : 'It has no stored photos.'}
              </li>
              <li>
                {p.past_bookings
                  ? `Its ${plural(p.past_bookings, 'past booking')} (completed or cancelled), payments and reviews stay, so everyone’s history stays complete.`
                  : 'It has no past bookings.'}
              </li>
              <li>The host’s space count and the public counts per state and activity are updated.</li>
              <li>The admin sends nothing: no email, text or push to the host.</li>
              <li>The space’s log keeps a full copy of what it was, with your name.</li>
            </ol>
          </div>
          {p.can_delete ? (
            <label className={styles.typeConfirm}>
              Type <strong>{WORD}</strong> (in capitals) to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={typed !== '' && !matches} />
              {matches ? (
                <span className={styles.typeOk}>
                  <CircleCheck size={14} aria-hidden="true" /> Ready
                </span>
              ) : null}
            </label>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
