import { ReadMore } from '@/components/common/ReadMore';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { ErrorState } from '@/components/common/States';
import { SpaceTime } from '@/components/common/SpaceTime';
import { PawLoader } from '@/components/common/PawLoader';
import { useAuth } from '@/context/useAuth';
import { IdentityAccessBar } from '@/modules/identity';
import { formatDay, formatNumber, formatWallClock } from '@/lib/format';
import { KIND_SHORT, KIND_TONE, reviewKeys, reviewsApi } from './api';
import { DeleteReviewDialog, VisibilityDialog } from './ReviewDialogs';
import { Stars } from './Stars';
import styles from './Reviews.module.css';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One review: what was written, by whom, about whom or what, on which booking, and the rating it counts towards. */
export default function ReviewDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const valid = Number.isInteger(id) && id > 0;
  const navigate = useNavigate();
  const { can } = useAuth();
  const canEdit = can('reviews.edit');
  const [visibilityOpen, setVisibilityOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const record = useQuery({ queryKey: reviewKeys.one(id), queryFn: ({ signal }) => reviewsApi.one(id, signal), enabled: valid });
  useEffect(() => {
    document.title = `Review ${rawId ?? ''} · Reviews · SniffSpace Admin`;
  }, [rawId]);

  if (!valid) return <ErrorState error={new Error('That review does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data) return <PawLoader label="Loading the review…" />;
  const { review: r, target, notice } = record.data;

  return (
    <>
      <PageHead
        title={`Review ${r.id}`}
        crumbs={[{ label: 'Listings' }, { label: 'Reviews', to: '/reviews' }, { label: `Review ${r.id}` }]}
        subtitle={<>{r.kind_label} · written {r.created ? formatWallClock(r.created) : 'on an unknown date'}<SpaceTime text={r.created_space_time} /></>}
        aside={
          <span className={styles.badges}>
            <Badge tone={KIND_TONE[r.kind]}>{KIND_SHORT[r.kind]}</Badge>
            {r.visible ? <Badge tone="success" dot>Shown</Badge> : <Badge tone="warning" dot>Hidden</Badge>}
          </span>
        }
        actions={
          canEdit ? (
            <>
              <LinkButton to={`/reviews/${r.id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>
                Edit
              </LinkButton>
              <Button variant="secondary" icon={r.visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />} onClick={() => setVisibilityOpen(true)}>
                {r.visible ? 'Hide' : 'Show again'}
              </Button>
              <Button variant="danger" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            </>
          ) : undefined
        }
      />
      <IdentityAccessBar />
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}
      <div className={styles.layout}>
        <Card title="What was written">
          <div className={styles.stack}>
            <Stars value={r.rating} size={20} />
            {r.text ? <ReadMore className={styles.text} text={r.text} lines={6} /> : <p className="text-muted">Stars only - no written review.</p>}
            {r.anonymous ? <Badge tone="neutral">Shown to others as anonymous</Badge> : null}
          </div>
        </Card>
        <div className={styles.stack}>
          <Card title="Who and what">
            <dl className={styles.facts}>
              <Fact label={`Written by (${r.reviewer?.role ?? '—'})`}>{r.reviewer ? <Link to={`/customers/${r.reviewer.id}`}>{r.reviewer.name}</Link> : 'Unknown'}</Fact>
              <Fact label="About">
                {r.about.kind === 'space' && r.about.id ? (
                  <Link to={`/spaces/${r.about.id}`}>{r.about.name}</Link>
                ) : r.about.kind === 'guest' && r.about.id ? (
                  <Link to={`/customers/${r.about.id}`}>{r.about.name}</Link>
                ) : (
                  r.about.name
                )}
                {r.kind === 'dog' && r.guest ? (
                  <>
                    {' '}
                    (owner <Link to={`/customers/${r.guest.id}`}>{r.guest.name}</Link>)
                  </>
                ) : null}
              </Fact>
              {r.kind !== 'space' && r.space ? (
                <Fact label="At the space">
                  <Link to={`/spaces/${r.space.id}`}>{r.space.name}</Link>
                </Fact>
              ) : null}
              <Fact label="Booking">
                {/* The booking number opens the booking, like every other record named on this page (owner, 30 Nov 2026). */}
                {r.booking ? (
                  <>
                    <Link to={`/bookings/${r.booking.id}`}>#{r.booking.code ?? r.booking.id}</Link>
                    {r.booking.date ? ` · ${formatDay(r.booking.date)}` : ''}
                  </>
                ) : (
                  '—'
                )}
              </Fact>
            </dl>
          </Card>
          <Card title="Rating it counts towards">
            {r.kind === 'guest' ? (
              <p className="text-muted">Reviews of guests have no rating.</p>
            ) : target ? (
              <dl className={styles.facts}>
                <Fact label={r.kind === 'space' ? 'The space’s rating' : 'The dog’s rating'}>
                  {target.avg_rating === null ? 'No rating yet' : <Stars value={target.avg_rating} />} · {formatNumber(target.total_review)} shown review{target.total_review === 1 ? '' : 's'}
                </Fact>
                <Fact label="This review">{r.visible ? 'Counts in it' : 'Hidden, so it does not count'}</Fact>
              </dl>
            ) : (
              <p className="text-muted">The {r.kind === 'space' ? 'space' : 'dog'} is no longer listed.</p>
            )}
          </Card>
        </div>
      </div>
      {canEdit ? (
        <>
          <VisibilityDialog review={visibilityOpen ? r : null} onClose={() => setVisibilityOpen(false)} />
          <DeleteReviewDialog review={deleteOpen ? r : null} onClose={() => setDeleteOpen(false)} onDeleted={() => navigate('/reviews', { replace: true })} />
        </>
      ) : null}
    </>
  );
}
