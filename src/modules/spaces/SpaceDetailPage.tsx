import { EmailLink, PhoneLink } from '@/components/common/Contact';
import { ReadMore } from '@/components/common/ReadMore';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Pencil, Power, PowerOff, Trash2 } from 'lucide-react';
import { Badge, Button, Card, LinkButton, PageHead } from '@/components/ui';
import { IdentityAccessBar } from '@/modules/identity';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ErrorState } from '@/components/common/States';
import { PawLoader } from '@/components/common/PawLoader';
import { Lightbox } from '@/components/common/Lightbox';
import { SpaceTime } from '@/components/common/SpaceTime';
import { useAuth } from '@/context/useAuth';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { formatMoney, formatNumber, formatWallClock } from '@/lib/format';
import { STATUS_TONE, spaceKeys, spacesApi } from './api';
import { DeleteSpaceDialog } from './DeleteSpaceDialog';
import { SpaceCalendar } from './SpaceCalendar';
import { SpaceHistory } from './SpaceHistory';
import { SpaceReviews } from './SpaceReviews';
import styles from './Spaces.module.css';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'calendar', label: 'Calendar' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'history', label: 'History' },
] as const;
type Tab = (typeof TABS)[number]['key'];
const TAB_KEYS: readonly string[] = TABS.map((t) => t.key);

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  /* A long written answer takes the full width under the short facts: in one narrow column it made
     a tall strip of text with a blank area beside it (owner, 30 Nov 2026). */
  const long = typeof value === 'string' && value.length > 80;
  return (
    <div className={long ? `${styles.fact} ${styles.factWide}` : styles.fact}>
      <dt>{label}</dt>
      <dd>{value === '' || value === null || value === undefined ? <span className="text-muted">—</span> : long ? <ReadMore text={value} /> : value}</dd>
    </div>
  );
}

function Chips({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <span className="text-muted">{empty}</span>;
  return (
    <span className={styles.chips}>
      {items.map((i) => (
        <Badge key={i} tone="neutral">
          {i}
        </Badge>
      ))}
    </span>
  );
}

function TextBlock({ title, text }: { title: string; text: string }) {
  if (!text) return null;
  return (
    <div className={styles.textBlock}>
      <h3>{title}</h3>
      {/* Stored text is shown as text: line breaks kept, nothing interpreted as markup. */}
      <ReadMore className={styles.text} text={text.replace(/<br\s*\/?>/gi, '\n')} />
    </div>
  );
}

/** One space as guests and the host see it, with why guests can or cannot find it. */
export default function SpaceDetailPage() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const valid = Number.isInteger(id) && id > 0;
  const record = useQuery({ queryKey: spaceKeys.one(id), queryFn: ({ signal }) => spacesApi.one(id, signal), enabled: valid });
  const s = record.data?.space;
  const [photoAt, setPhotoAt] = useState<number | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useAuth();
  const canEdit = can('spaces.edit');
  const canDelete = can('spaces.delete');
  const queryClient = useQueryClient();
  const [switchTo, setSwitchTo] = useState<boolean | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const askedTab = searchParams.get('tab') ?? 'overview';
  const tab: Tab = TAB_KEYS.includes(askedTab) ? (askedTab as Tab) : 'overview';
  const setTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'overview') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };
  const status = useMutation({ mutationFn: (active: boolean) => spacesApi.setActive(id, active) });
  const name = s ? s.name || `Space ${s.id}` : 'Space';
  useEffect(() => {
    document.title = `${name} · Spaces · SniffSpace Admin`;
  }, [name]);

  if (!valid) return <ErrorState error={new Error('That space does not exist.')} />;
  if (record.error) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (!record.data || !s) return <PawLoader label="Loading the space…" />;
  const { calendar, bookings, notice } = record.data;
  const reasonClass = s.status === 'live' ? styles.reasonLive : s.status === 'draft' ? '' : styles.reasonWarn;
  const isOn = s.status !== 'inactive';

  const confirmSwitch = async () => {
    if (switchTo === null) return;
    try {
      const result = await status.mutateAsync(switchTo);
      const follow = result.warnings?.length ? ` Some follow-up steps need a look: ${result.warnings.join(', ')}.` : '';
      const onText =
        s.status === 'draft'
          ? 'It is still a draft, so guests can’t find it until the host publishes it.'
          : result.went_live
            ? 'It went live for the first time.'
            : 'Guests can find it again if it has opening hours.';
      toast.success(
        result.changed ? (switchTo ? `${name} is switched on` : `${name} is switched off`) : 'Nothing to change',
        result.changed ? `${switchTo ? onText : 'Guests can no longer find or book it.'}${follow}` : switchTo ? 'It was already switched on.' : 'It was already switched off.',
      );
      void queryClient.invalidateQueries({ queryKey: spaceKeys.all });
    } catch (error) {
      toast.error('The space was not changed', messageOf(error));
    }
    setSwitchTo(null);
  };

  return (
    <>
      <PageHead
        title={name}
        crumbs={[{ label: 'Listings' }, { label: 'Spaces', to: '/spaces' }, { label: name }]}
        subtitle={`Space ${s.id}${s.space_no ? ` · number ${s.space_no}` : ''} · ${[s.suburb, s.state, s.postcode].filter(Boolean).join(', ') || 'no address yet'}`}
        aside={<Badge tone={STATUS_TONE[s.status]} dot>{s.status_label}</Badge>}
        actions={
          <>
            {canEdit ? (
              <LinkButton to={`/spaces/${s.id}/edit`} variant="primary" icon={<Pencil size={16} aria-hidden="true" />}>
                Edit
              </LinkButton>
            ) : null}
            {canEdit ? (
              isOn ? (
                <Button variant="secondary" icon={<PowerOff size={16} aria-hidden="true" />} onClick={() => setSwitchTo(false)}>
                  Switch off
                </Button>
              ) : (
                <Button variant="secondary" icon={<Power size={16} aria-hidden="true" />} onClick={() => setSwitchTo(true)}>
                  Switch on
                </Button>
              )
            ) : null}
            {canDelete ? (
              <Button variant="danger" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            ) : null}
          </>
        }
      />
      <p className={`${styles.reason} ${reasonClass}`} role="status">
        {s.status_reason}
      </p>
      <IdentityAccessBar />
      {notice ? (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      ) : null}

      <div className={styles.tabs} role="tablist" aria-label="Space sections">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={styles.tab} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key === 'reviews' ? <span className={styles.tabCount}>{formatNumber(s.reviews)}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'reviews' ? <SpaceReviews spaceId={s.id} canEdit={can('reviews.edit')} /> : null}
      {tab === 'history' ? <SpaceHistory key={s.id} spaceId={s.id} /> : null}
      {tab === 'calendar' ? <SpaceCalendar spaceId={s.id} canEdit={can('spaces.calendar')} /> : null}

      {tab === 'overview' ? (
      <div className={styles.layout}>
        <div className={styles.stack}>
          <Card title={`Photos (${s.photos.length})`}>
            {s.photos.length ? (
              <div className={styles.gallery}>
                {s.photos.map((url, i) => (
                  <button key={url} type="button" className={styles.photo} onClick={() => setPhotoAt(i)} aria-label={`View photo ${i + 1} of ${s.photos.length}`}>
                    <img src={url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-muted">No photos yet.</span>
            )}
          </Card>

          <Lightbox images={s.photos} index={photoAt} title={name} onIndex={setPhotoAt} onClose={() => setPhotoAt(null)} />

          <Card title="The space">
            <dl className={styles.facts}>
              <Fact label="Address" value={s.address} />
              <Fact label="Size" value={s.size === null ? '' : `${formatNumber(s.size)} ${s.size_unit}`.trim()} />
              <Fact label="Fencing" value={[s.fencing, s.fence_type, s.fence_height].filter(Boolean).join(' · ')} />
              <Fact label="Dog sizes" value={s.dog_sizes.join(', ')} />
              <Fact label="Other pets on the property" value={s.other_pets} />
              <Fact label="People on the property" value={s.people_on_property} />
              <Fact label="Contactless entry" value={s.contactless_entry ? 'Yes' : 'No'} />
              <Fact label="Location" value={s.latitude !== null && s.longitude !== null ? `${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}` : ''} />
            </dl>
          </Card>

          <Card title="What it offers">
            <dl className={styles.facts}>
              <Fact label="Activities" value={<Chips items={s.activities} empty="None chosen" />} />
              <Fact label="Amenities" value={<Chips items={s.amenities} empty="None chosen" />} />
              <Fact label="Things to consider" value={<Chips items={s.things_to_consider} empty="None chosen" />} />
            </dl>
          </Card>

          {s.short_description || s.description || s.access_instructions || s.booking_instructions ? (
            <Card title="Descriptions">
              <TextBlock title="Short description" text={s.short_description} />
              <TextBlock title="Description" text={s.description} />
              <TextBlock title="Access instructions" text={s.access_instructions} />
              <TextBlock title="Booking instructions" text={s.booking_instructions} />
            </Card>
          ) : null}
        </div>

        <div className={styles.stack}>
          <Card title="Host">
            {s.host_id ? (
              <dl className={`${styles.facts} ${styles.factsRows}`}>
                <Fact label="Name" value={<Link to={`/customers/${s.host_id}`}>{s.host_name}</Link>} />
                <Fact label="Email" value={<EmailLink value={s.host_email ?? 'Not available'} />} />
                <Fact label="Mobile" value={<PhoneLink value={s.host_mobile ?? 'Not available'} />} />
              </dl>
            ) : (
              <span className="text-muted">No host recorded.</span>
            )}
          </Card>

          <Card title="Prices and limits">
            <dl className={`${styles.facts} ${styles.factsRows}`}>
              <Fact label="Per hour" value={s.price_cents === null ? '' : formatMoney(s.price_cents)} />
              <Fact label="Dogs included" value={s.dogs_included} />
              <Fact label="Each extra dog" value={s.extra_dog_cents === null ? '' : formatMoney(s.extra_dog_cents)} />
              <Fact label="Max dogs" value={s.max_dogs} />
              <Fact label="Max hours per booking" value={s.max_hours} />
              <Fact label="Gap between bookings" value={s.gap_between_bookings ? `${s.gap_between_bookings} min` : ''} />
              <Fact label="Book at least" value={s.advance_booking_hours ? `${s.advance_booking_hours} h ahead` : ''} />
            </dl>
          </Card>

          <Card title="Opening hours" description={calendar.has_row ? 'Hours are in the space’s local time.' : 'No calendar has been saved yet.'}>
            <ul className={styles.week}>
              {calendar.weekly.map((d) => (
                <li key={d.day}>
                  <span className={styles.weekDay}>{d.day}</span>
                  {/* Each opening is its own chip, so a day with several openings wraps into tidy rows
                      and a closed day is plain at a glance (owner, 30 Nov 2026). */}
                  {d.open && d.times.length ? (
                    <span className={styles.slots}>
                      {d.times.map((t) => <span className={styles.slot} key={`${t.from}-${t.to}`}>{`${t.from}–${t.to}`}</span>)}
                    </span>
                  ) : <span className={styles.closed}>{d.open ? 'Open (no times saved)' : 'Closed'}</span>}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Bookings and reviews">
            <div className={styles.counts}>
              <div className={styles.count}>
                <div className={styles.countValue}>{formatNumber(bookings.upcoming)}</div>
                <div className={styles.countLabel}>upcoming</div>
              </div>
              <div className={styles.count}>
                <div className={styles.countValue}>{formatNumber(bookings.completed)}</div>
                <div className={styles.countLabel}>completed</div>
              </div>
              <div className={styles.count}>
                <div className={styles.countValue}>{formatNumber(bookings.cancelled)}</div>
                <div className={styles.countLabel}>cancelled</div>
              </div>
              <div className={styles.count}>
                <div className={styles.countValue}>{s.rating === null ? '—' : `${s.rating.toFixed(1)} ★`}</div>
                <div className={styles.countLabel}>{formatNumber(s.reviews)} reviews</div>
              </div>
            </div>
          </Card>

          <Card title="Dates" description="Sydney time is shown first.">
            <dl className={`${styles.facts} ${styles.factsRows}`}>
              <Fact label="Created" value={s.created ? <>{formatWallClock(s.created)}<SpaceTime text={s.created_space_time} /></> : ''} />
              <Fact label="Went live" value={s.live_since ? <>{formatWallClock(s.live_since)}<SpaceTime text={s.live_since_space_time} /></> : 'Not yet'} />
              <Fact label="Last updated" value={s.updated ? <>{formatWallClock(s.updated)}<SpaceTime text={s.updated_space_time} /></> : ''} />
            </dl>
            {s.youtube_link ? (
              <p>
                <a href={s.youtube_link} target="_blank" rel="noreferrer noopener">
                  Video <ExternalLink size={12} aria-hidden="true" />
                </a>
              </p>
            ) : null}
          </Card>
        </div>
      </div>
      ) : null}

      <ConfirmDialog
        open={switchTo !== null}
        tone={switchTo === false ? 'danger' : 'default'}
        title={switchTo ? 'Switch this space on?' : 'Switch this space off?'}
        message={
          switchTo
            ? `${name} can be found and booked again${s.status === 'draft' ? ' once the host publishes the draft' : calendar.has_row ? '' : ' once it has opening hours'}. No space alert is sent about it and nothing is sent to the host.`
            : `${name} disappears from search and cannot be booked. A space with upcoming bookings can’t be switched off. Nothing is sent to the host.`
        }
        confirmLabel={switchTo ? 'Switch on' : 'Switch off'}
        busy={status.isPending}
        onCancel={() => setSwitchTo(null)}
        onConfirm={confirmSwitch}
      />
      <DeleteSpaceDialog open={deleteOpen} spaceId={s.id} name={name} onClose={() => setDeleteOpen(false)} />
    </>
  );
}
