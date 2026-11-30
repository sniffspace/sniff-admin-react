import { ReadMore } from '@/components/common/ReadMore';
import { useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Eye, EyeOff, Pencil, Trash2 } from 'lucide-react';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import { Pagination } from '@/components/common/Pagination';
import { SpaceTime } from '@/components/common/SpaceTime';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { formatNumber, formatWallClock } from '@/lib/format';
import { KIND_SHORT, KIND_TONE } from '@/modules/reviews/api';
import type { Review } from '@/modules/reviews/api';
import { DeleteReviewDialog, VisibilityDialog } from '@/modules/reviews/ReviewDialogs';
import { Stars } from '@/modules/reviews/Stars';
import { spaceKeys, spacesApi } from './api';
import type { ReviewSide, ReviewVisibility } from './api';
import styles from './Spaces.module.css';

const FILTERS: { value: ReviewVisibility; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'shown', label: 'Shown' },
  { value: 'hidden', label: 'Hidden' },
];
const SIDES: readonly (readonly [ReviewSide, string])[] = [
  ['space', 'Guests about this space'],
  ['guests', 'This host about guests and dogs'],
];

/**
 * A space's reviews both ways round: what guests wrote about the space, and
 * what its host wrote about the guests and dogs of its bookings.
 */
export function SpaceReviews({ spaceId, canEdit }: { spaceId: number; canEdit: boolean }) {
  const [about, setAbout] = useState<ReviewSide>('space');
  const [visibility, setVisibility] = useState<ReviewVisibility>('all');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [visibilityFor, setVisibilityFor] = useState<Review | null>(null);
  const [deleteFor, setDeleteFor] = useState<Review | null>(null);

  const list = useQuery({
    queryKey: spaceKeys.reviews(spaceId, `${about}:${visibility}:${page}:${perPage}`),
    queryFn: ({ signal }) => spacesApi.reviews(spaceId, { about, page, per_page: perPage, visibility }, signal),
    placeholderData: keepPreviousData,
  });

  if (list.error) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  if (!list.data) return <PawLoader layout="section" label="Loading the reviews…" />;
  const { rows, summary, notice } = list.data;
  const differs = about === 'space' && (summary.stored_reviews !== summary.shown || summary.rating !== summary.stored_rating);
  const back = encodeURIComponent(`/spaces/${spaceId}?tab=reviews`);

  return (
    <div className={styles.stack}>
      <div className={styles.segmented} role="radiogroup" aria-label="Which reviews">
        {SIDES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={about === value}
            className={styles.segment}
            onClick={() => {
              setAbout(value);
              setPage(1);
            }}
          >
            {label} <span className={styles.tabCount}>{formatNumber(summary.sides[value])}</span>
          </button>
        ))}
      </div>

      <Card>
        <div className={styles.reviewSummary}>
          <div>
            {about === 'space' ? (
              <>
                <div className={styles.bigRating}>{summary.rating === null ? '—' : summary.rating.toFixed(1)}</div>
                <Stars value={summary.rating} showValue={false} />
                <p className="text-muted">What guests see, from {formatNumber(summary.shown)} shown review{summary.shown === 1 ? '' : 's'}.</p>
              </>
            ) : (
              <p className="text-muted">What this host wrote about the guests and dogs of its bookings. Reviews of guests have no rating; reviews of dogs count in each dog’s rating.</p>
            )}
          </div>
          <dl className={styles.reviewCounts}>
            <div>
              <dt>All</dt>
              <dd>{formatNumber(summary.all)}</dd>
            </div>
            <div>
              <dt>Shown</dt>
              <dd>{formatNumber(summary.shown)}</dd>
            </div>
            <div>
              <dt>Hidden</dt>
              <dd>{formatNumber(summary.hidden)}</dd>
            </div>
          </dl>
        </div>
        {differs ? (
          <p className={styles.notice} role="status">
            The rating saved on the space ({summary.stored_rating === null ? 'none' : summary.stored_rating.toFixed(1)} from {formatNumber(summary.stored_reviews)}) is
            out of step with its reviews. Hiding, showing or editing any review recalculates it.
          </p>
        ) : null}
        {notice ? (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        ) : null}
      </Card>

      <div className={styles.segmented} role="radiogroup" aria-label="Show reviews">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={visibility === f.value}
            className={styles.segment}
            onClick={() => {
              setVisibility(f.value);
              setPage(1);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <Card>
          <p className="text-muted">
            {visibility === 'hidden'
              ? 'No hidden reviews.'
              : visibility === 'shown'
                ? 'No shown reviews.'
                : about === 'space'
                  ? 'No guest has reviewed this space yet.'
                  : 'This host has not reviewed any guest or dog here yet.'}
          </p>
        </Card>
      ) : (
        <ul className={styles.reviewList}>
          {rows.map((r) => (
            <li key={r.id} className={`${styles.review} ${r.visible ? '' : styles.reviewHidden}`}>
              <div className={styles.reviewHead}>
                <Stars value={r.rating} />
                <span className={styles.reviewBadges}>
                  {about === 'guests' ? <Badge tone={KIND_TONE[r.kind]}>{KIND_SHORT[r.kind]}</Badge> : null}
                  {r.visible ? null : <Badge tone="warning">Hidden</Badge>}
                  {r.anonymous ? <Badge tone="neutral">Anonymous to others</Badge> : null}
                </span>
              </div>
              {r.text ? <ReadMore className={styles.text} text={r.text} lines={3} /> : <p className="text-muted">No written review.</p>}
              <div className={styles.reviewFoot}>
                <span>
                  {r.reviewer ? <Link to={`/customers/${r.reviewer.id}`}>{r.reviewer.name}</Link> : 'Unknown'}
                  {about === 'guests' ? (
                    <>
                      {' about '}
                      {r.about.kind === 'guest' && r.about.id ? <Link to={`/customers/${r.about.id}`}>{r.about.name}</Link> : r.about.name}
                    </>
                  ) : null}
                  {r.created ? ` · ${formatWallClock(r.created)}` : ''}
                  {r.booking ? ` · booking #${r.booking.code ?? r.booking.id}` : ''}
                  <SpaceTime text={r.created_space_time} />
                </span>
                <span className={styles.reviewBadges}>
                  <LinkButton to={`/reviews/${r.id}`} size="sm" variant="ghost">
                    Open
                  </LinkButton>
                  {canEdit ? (
                    <>
                      <LinkButton to={`/reviews/${r.id}/edit?back=${back}`} size="sm" variant="secondary" icon={<Pencil size={14} aria-hidden="true" />}>
                        Edit
                      </LinkButton>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={r.visible ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                        onClick={() => setVisibilityFor(r)}
                      >
                        {r.visible ? 'Hide' : 'Show again'}
                      </Button>
                      <Button size="sm" variant="ghost" icon={<Trash2 size={14} aria-hidden="true" />} onClick={() => setDeleteFor(r)}>
                        Delete
                      </Button>
                    </>
                  ) : null}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {list.data.total > 0 ? (
        <Pagination
          page={page}
          perPage={perPage}
          total={list.data.total}
          totalPages={list.data.total_pages}
          onPage={setPage}
          onPerPage={(n) => {
            setPerPage(n);
            setPage(1);
          }}
        />
      ) : null}

      {canEdit ? (
        <>
          <VisibilityDialog review={visibilityFor} spaceId={spaceId} onClose={() => setVisibilityFor(null)} />
          <DeleteReviewDialog review={deleteFor} spaceId={spaceId} onClose={() => setDeleteFor(null)} />
        </>
      ) : null}
    </div>
  );
}
