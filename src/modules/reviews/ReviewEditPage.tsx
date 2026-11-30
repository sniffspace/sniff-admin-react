import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, PageHead, textareaClassName } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { REASON_MAX, REVIEW_MAX, ratingAfter, reviewKeys, reviewsApi, textError } from './api';
import type { Review } from './api';
import { StarInput } from './Stars';
import styles from './Reviews.module.css';

/* The app's restricted-word list for free text (sniff-node findRestrictedFreeTextWords); the server checks again. */
const RESTRICTED = ['sniffspace', 'admin', 'administrator', 'superadmin', 'superuser', 'noreply', 'moderator', 'asic', 'mygov', 'ato', 'serviceaustralia', 'centrelink', 'centerlink', 'medicare', 'rspca', 'government'];
const restricted = (text: string) => {
  const found = [...new Set(text.split(/[^a-z0-9]+/i).filter((w) => RESTRICTED.includes(w.toLowerCase())))];
  return found.length ? `“${found.slice(0, 2).join(', ')}${found.length > 2 ? ', etc' : ''}” is not allowed here. Please use different wording.` : '';
};

function EditForm({ review, back }: { review: Review; back: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  /* Half stars are offered; an old rating that is not a half step is rounded to the nearest one for the picker. */
  const [rating, setRating] = useState(review.rating === null ? 5 : Math.min(5, Math.max(1, Math.round(review.rating * 2) / 2)));
  const [text, setText] = useState(review.text);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const saving = useRef(false);
  const save = useMutation({ mutationFn: () => reviewsApi.update(review.id, { rating, text, reason }) });

  const textProblem = textError('The review', text, REVIEW_MAX) || restricted(text);
  const reasonProblem = textError('The reason', reason, REASON_MAX);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (textProblem || reasonProblem || saving.current) return;
    saving.current = true;
    try {
      const result = await save.mutateAsync();
      toast.success(result.changed === false ? 'Nothing changed' : 'Review saved', result.changed === false ? 'Nothing was different, so nothing was saved.' : ratingAfter(review.kind, result));
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      navigate(back, { replace: true });
    } catch (error) {
      toast.error('The review was not saved', messageOf(error));
    } finally { saving.current = false; }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
      <Card title="Review details" description={`${review.kind_label} · by ${review.reviewer?.name ?? 'unknown'} · about ${review.about.name}`}>
        <div className={styles.stack}>
          <StarInput value={rating} onChange={setRating} />
          <Field label="Written review" hint={`${text.trim().length} of ${REVIEW_MAX} characters. Leave it empty for stars only.`} error={tried || text ? textProblem || undefined : undefined}>
            {({ id, describedBy, invalid }) => (
              <textarea id={id} className={textareaClassName} rows={5} value={text} maxLength={Math.max(review.text.length, REVIEW_MAX)} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setText(e.target.value)} />
            )}
          </Field>
          {review.text_has_markup ? <p className={styles.notice}>The old site stored formatting in this review. Saving stores it as plain text, with its line breaks.</p> : null}

        </div>
        <div className={styles.editNote}>
        <Field label="Reason (optional)" hint={`${reason.trim().length} of ${REASON_MAX} characters`} error={tried || reason ? reasonProblem || undefined : undefined}>
          {({ id, describedBy, invalid }) => (
            <textarea id={id} className={textareaClassName} rows={2} value={reason} maxLength={REASON_MAX} aria-describedby={describedBy} aria-invalid={invalid} onChange={(e) => setReason(e.target.value)} />
          )}
        </Field>
        </div>
      </Card>
      <div className={styles.formActions}>
        <Button type="submit" variant="primary" loading={save.isPending}>
          Save
        </Button>
        <Button variant="secondary" onClick={() => navigate(back)} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Editing a review the app's way; Save goes back to where the edit began (the review, or the space's reviews). */
export default function ReviewEditPage() {
  const { id: rawId } = useParams();
  const [searchParams] = useSearchParams();
  const id = Number(rawId);
  const valid = Number.isInteger(id) && id > 0;
  const record = useQuery({ queryKey: reviewKeys.one(id), queryFn: ({ signal }) => reviewsApi.one(id, signal), enabled: valid, staleTime: 0 });
  /* Only an in-admin path is followed back, never an address from outside. */
  const from = searchParams.get('back') ?? '';
  const back = /^\/(spaces\/\d+(\?tab=reviews)?|reviews(\/\d+)?)$/.test(from) ? from : `/reviews/${id}`;
  useEffect(() => {
    document.title = `Edit review ${rawId ?? ''} · Reviews · SniffSpace Admin`;
  }, [rawId]);

  if (!valid) return <ErrorState error={new Error('That review does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading the review…" />;
  const r = record.data.review;
  return (
    <>
      <PageHead title={`Edit review ${r.id}`} crumbs={[{ label: 'Listings' }, { label: 'Reviews', to: '/reviews' }, { label: `Review ${r.id}`, to: `/reviews/${r.id}` }, { label: 'Edit' }]} />
      <EditForm review={r} back={back} />
    </>
  );
}
