import { http } from '@/lib/http';
import type { Id, ListResult, StatusDef } from '@/types';

/** space = a guest about a space · guest = a host about a guest · dog = a host about a dog (the old site's kind). */
export type ReviewKind = 'space' | 'guest' | 'dog';

export interface ReviewPerson {
  id: number;
  name: string;
}

export interface Review {
  id: number;
  kind: ReviewKind;
  kind_label: string;
  rating: number | null;
  text: string;
  /** The old site stored markup in this review; saving an edit stores it as plain text. */
  text_has_markup: boolean;
  /** The reviewer asked to be shown as anonymous to other people. */
  anonymous: boolean;
  visible: boolean;
  /** Sydney wall clock, as stored. */
  created: string | null;
  created_space_time?: string | null;
  reviewer: (ReviewPerson & { role: 'Guest' | 'Host' }) | null;
  about: { kind: ReviewKind; id: number | null; name: string };
  host: ReviewPerson | null;
  guest: ReviewPerson | null;
  space: ReviewPerson | null;
  booking: { id: number; code: string | null; date: string | null } | null;
}

export interface ReviewSummary {
  all: number;
  shown: number;
  hidden: number;
  kinds?: Record<ReviewKind, number>;
  rating: number | null;
}

export type ReviewList = ListResult<Review> & { summary: ReviewSummary; notice: string | null };

export interface ReviewRecord {
  review: Review;
  /** The space's or dog's rating as stored; null for a review of a guest. */
  target: { avg_rating: number | null; total_review: number } | null;
  notice: string | null;
}

export interface ReviewChange {
  changed?: boolean;
  deleted?: boolean;
  visible?: boolean;
  avg_rating: number | null;
  total_review: number | null;
  warnings: string[];
}

export interface ReviewEdit {
  rating: number;
  text: string;
  anonymous?: boolean;
  reason?: string;
}

type Params = Record<string, string | number | string[]>;

/* The same changes through either door: the Reviews page, or a space's page (which also checks the review is that space's). */
const base = (id: Id, spaceId?: Id) => (spaceId ? `/spaces/${spaceId}/reviews/${id}` : `/reviews/${id}`);

export const reviewsApi = {
  list: (params: Params, signal?: AbortSignal) => http.get<ReviewList>('/reviews', { params, signal }),
  one: (id: Id, signal?: AbortSignal) => http.get<ReviewRecord>(`/reviews/${id}`, { signal }),
  setVisible: (id: Id, visible: boolean, reason: string, spaceId?: Id) =>
    spaceId
      ? http.patch<ReviewChange>(base(id, spaceId), { visible, ...(reason.trim() ? { reason: reason.trim() } : {}) })
      : http.patch<ReviewChange>(`${base(id)}/visibility`, { visible, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
  update: (id: Id, body: ReviewEdit, spaceId?: Id) =>
    http.put<ReviewChange>(base(id, spaceId), { rating: body.rating, text: body.text.trim(), anonymous: body.anonymous, ...(body.reason?.trim() ? { reason: body.reason.trim() } : {}) }),
  remove: (id: Id, reason: string, spaceId?: Id) => http.post<ReviewChange>(`${base(id, spaceId)}/delete`, { confirm: 'DELETE', ...(reason.trim() ? { reason: reason.trim() } : {}) }),
};

export const reviewKeys = {
  all: ['reviews'] as const,
  list: (key: string) => ['reviews', 'list', key] as const,
  one: (id: Id) => ['reviews', 'one', id] as const,
};

export const KIND_TONE: Record<ReviewKind, 'info' | 'neutral' | 'warning'> = { space: 'info', guest: 'neutral', dog: 'warning' };

/** Every status a review can have: the word on its badge and the colour of the badge, the list row and the colour key (owner, 3 Dec 2026). */
export const REVIEW_STATUS = {
  shown: { label: 'Shown', tone: 'success' },
  hidden: { label: 'Hidden', tone: 'warning' },
} as const satisfies Record<string, StatusDef>;

/**
 * A review's status: shown on the site, or hidden by an admin.
 *
 * @param {Pick<Review, 'visible'>} r - The review.
 * @returns {StatusDef} The status's word and colour.
 */
export const reviewStatus = (r: Pick<Review, 'visible'>): StatusDef => (r.visible ? REVIEW_STATUS.shown : REVIEW_STATUS.hidden);
export const KIND_SHORT: Record<ReviewKind, string> = { space: 'About a space', guest: 'About a guest', dog: 'About a dog' };

/** "The space's rating is now 4.5 from 12 reviews." - from what the server answered. */
export const ratingAfter = (kind: ReviewKind, r: ReviewChange) => {
  if (kind === 'guest' || r.total_review === null) return 'Reviews of guests have no rating, so nothing was recounted.';
  const what = kind === 'space' ? 'space’s' : 'dog’s';
  return r.total_review ? `The ${what} rating is now ${(r.avg_rating ?? 0).toFixed(1)} from ${r.total_review} review${r.total_review === 1 ? '' : 's'}.` : `The ${what} rating is now empty (no shown reviews).`;
};

/* The site's free-text rule and the app's limits, checked before sending (the server checks again). */
export const REVIEW_MAX = 2000;
export const REASON_MAX = 500;
export const textError = (label: string, text: string, max: number) =>
  /[<>]/.test(text) ? `${label} can’t contain < or >.` : text.trim().length > max ? `${label} can be up to ${max} characters.` : '';
