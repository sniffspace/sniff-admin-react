import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, Info } from 'lucide-react';
import { Button, Field, textareaClassName } from '@/components/ui';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import danger from '@/components/common/DangerDialog.module.css';
import { REASON_MAX, ratingAfter, reviewsApi, textError } from './api';
import type { Review } from './api';
import { Stars } from './Stars';
import styles from './Reviews.module.css';

/** Invalidates every list and record that can show a review or a rating. */
const useRefresh = () => {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['reviews'] });
    void queryClient.invalidateQueries({ queryKey: ['spaces'] });
  };
};

function Quote({ review }: { review: Review }) {
  return (
    <blockquote className={styles.quote}>
      <Stars value={review.rating} />
      {review.text ? <p className={styles.text}>{review.text}</p> : <p className="text-muted">No written review.</p>}
      <footer>
        {review.reviewer?.name ?? 'Unknown'} · {review.kind_label.toLowerCase()} · {review.about.name}
      </footer>
    </blockquote>
  );
}

function Reason({ value, onChange, touched }: { value: string; onChange: (v: string) => void; touched: boolean }) {
  const error = textError('The reason', value, REASON_MAX);
  return (
    <Field label="Reason (optional, kept in the logs)" hint={`${value.trim().length} of ${REASON_MAX} characters`} error={touched || value ? error || undefined : undefined}>
      {({ id, describedBy, invalid }) => (
        <textarea id={id} className={textareaClassName} value={value} rows={3} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

const consequence = (review: Review, hiding: boolean) => {
  const where = review.kind === 'space' ? 'the space’s page' : 'the guest’s profile';
  const figure =
    review.kind === 'space' ? 'the space’s rating and the host’s rating' : review.kind === 'dog' ? 'the dog’s rating and its owner’s dog rating' : 'nothing else (reviews of guests have no rating)';
  return hiding
    ? `It is taken off ${where} and out of ${figure}. Nothing is sent to anyone. You can show it again at any time.`
    : `It goes back on ${where} and counts in ${figure} again. Nothing is sent to anyone.`;
};

/** Hide or show a review again, with an optional reason. */
export function VisibilityDialog({ review, spaceId, onClose }: { review: Review | null; spaceId?: number; onClose: () => void }) {
  const refresh = useRefresh();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    setReason('');
    setTouched(false);
  }, [review]);
  const change = useMutation({ mutationFn: (r: Review) => reviewsApi.setVisible(r.id, !r.visible, reason, spaceId) });
  const hiding = Boolean(review?.visible);

  const confirm = async () => {
    if (!review) return;
    setTouched(true);
    if (textError('The reason', reason, REASON_MAX)) return;
    try {
      const result = await change.mutateAsync(review);
      toast.success(result.changed === false ? 'Nothing to change' : hiding ? 'Review hidden' : 'Review shown again', result.changed === false ? (hiding ? 'It was already hidden.' : 'It was already shown.') : ratingAfter(review.kind, result));
      refresh();
      onClose();
    } catch (error) {
      toast.error('The review was not changed', messageOf(error));
    }
  };

  return (
    <Modal
      open={Boolean(review)}
      title={hiding ? 'Hide this review?' : 'Show this review again?'}
      description={review ? consequence(review, hiding) : undefined}
      onClose={onClose}
      busy={change.isPending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={change.isPending}>
            Cancel
          </Button>
          <Button variant={hiding ? 'danger' : 'primary'} onClick={() => void confirm()} loading={change.isPending}>
            {hiding ? 'Hide review' : 'Show review'}
          </Button>
        </>
      }
    >
      {review ? (
        <div className={styles.dialogBody}>
          <Quote review={review} />
          <Reason value={reason} onChange={setReason} touched={touched} />
        </div>
      ) : null}
    </Modal>
  );
}

/** Delete a review for good: what happens, an optional reason, typing DELETE confirms. */
export function DeleteReviewDialog({ review, spaceId, onClose, onDeleted }: { review: Review | null; spaceId?: number; onClose: () => void; onDeleted?: () => void }) {
  const refresh = useRefresh();
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    setReason('');
    setTyped('');
    setTouched(false);
  }, [review]);
  const remove = useMutation({ mutationFn: (r: Review) => reviewsApi.remove(r.id, reason, spaceId) });
  const matches = typed.trim() === 'DELETE';

  const confirm = async () => {
    if (!review) return;
    setTouched(true);
    if (textError('The reason', reason, REASON_MAX) || !matches) return;
    try {
      const result = await remove.mutateAsync(review);
      toast.success('Review deleted', ratingAfter(review.kind, result));
      refresh();
      onClose();
      onDeleted?.();
    } catch (error) {
      toast.error('The review was not deleted', messageOf(error));
    }
  };

  return (
    <Modal
      open={Boolean(review)}
      title="Delete this review?"
      description="This cannot be undone. If you only want guests not to see it, hide it instead."
      onClose={onClose}
      busy={remove.isPending}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={remove.isPending}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={remove.isPending} disabled={!matches}>
            Delete review
          </Button>
        </>
      }
    >
      {review ? (
        <div className={danger.body}>
          <Quote review={review} />
          <div className={danger.steps}>
            <p className={danger.stepsTitle}>
              <Info size={16} aria-hidden="true" /> What happens
            </p>
            <ol>
              <li>The review is removed for good, from the site and the app.</li>
              <li>{review.kind === 'guest' ? 'Reviews of guests have no rating, so no figure changes.' : `The ${review.kind === 'space' ? 'space’s and the host’s' : 'dog’s and its owner’s'} rating are worked out again without it.`}</li>
              <li>The logs keep a full copy of the review, with your name and the reason.</li>
              <li>Nothing is sent to anyone.</li>
            </ol>
          </div>
          <Reason value={reason} onChange={setReason} touched={touched} />
          <label className={danger.typeConfirm}>
            Type <strong>DELETE</strong> (in capitals) to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} aria-invalid={typed !== '' && !matches} />
            {matches ? (
              <span className={danger.typeOk}>
                <CircleCheck size={14} aria-hidden="true" /> Ready
              </span>
            ) : null}
          </label>
        </div>
      ) : null}
    </Modal>
  );
}
