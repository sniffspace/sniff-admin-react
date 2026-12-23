import type { ServerPagination } from '@/types';
import { http } from '@/lib/http';
import type { Id, ListResult, RowTone, StatusDef } from '@/types';
import type { Review } from '@/modules/reviews/api';

export type SpaceStatus = 'live' | 'draft' | 'inactive' | 'no_calendar';

export interface SpaceRow {
  id: Id;
  space_no: number | null;
  name: string;
  host_id: number | null;
  host_name: string;
  host_email: string | null;
  /* 'masked' before the access code; 'pending' after it while the server is still reading the host. */
  host_identity: 'masked' | 'pending' | 'ok' | 'unavailable' | 'missing';
  suburb: string;
  state: string;
  postcode: string;
  price_cents: number | null;
  extra_dog_cents: number | null;
  dogs_included: number | null;
  max_dogs: number | null;
  max_hours: number | null;
  status: SpaceStatus;
  status_label: string;
  rating: number | null;
  reviews: number;
  /** Sydney time, shown as stored. */
  created: string | null;
  created_space_time?: string | null;
  live_since: string | null;
  live_since_space_time?: string | null;
}

export interface SpaceDetail extends SpaceRow {
  host_mobile: string | null;
  host_account_type: string | null;
  status_reason: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  size: number | null;
  size_unit: string;
  fencing: string;
  fence_type: string;
  fence_height: string;
  dog_sizes: string[];
  short_description: string;
  description: string;
  access_instructions: string;
  booking_instructions: string;
  activities: string[];
  amenities: string[];
  things_to_consider: string[];
  other_pets: string;
  people_on_property: string;
  contactless_entry: boolean;
  gap_between_bookings: number | null;
  advance_booking_hours: number | null;
  youtube_link: string;
  photos: string[];
  updated: string | null;
  updated_space_time?: string | null;
  completed: string | null;
}

export interface SpaceRecord {
  space: SpaceDetail;
  calendar: {
    has_row: boolean;
    weekly: { day: string; open: boolean; times: { from: string; to: string }[] }[];
    first_available_date: string | null;
    special_dates: unknown[];
  };
  bookings: { upcoming: number; cancelled: number; completed: number; other: number };
  notice: string | null;
}

type Params = Record<string, string | number | string[]>;

export interface StatusChange {
  changed: boolean;
  isactive: 0 | 1;
  went_live?: boolean;
  /** Follow-up steps that could not be done after the change was saved. */
  warnings?: string[];
}

export interface SpaceDeletionPreview {
  id: number;
  space_no: number | null;
  name: string;
  upcoming_bookings: number;
  past_bookings: number;
  photos: number;
  can_delete: boolean;
}

export interface SpacePhoto {
  main: string;
  thumb: string;
}

/** The edit form: column names, values as stored (an old value nobody can pick today is kept as it is). */
export interface SpaceForm {
  name: string;
  shortdesc: string;
  longdesc: string;
  address: string;
  flatNumber: string;
  streetNumber: string;
  streetName: string;
  streetType: string;
  country: string;
  addresstype: 'default' | 'other' | '';
  suburb: string;
  state: string;
  postcode: string;
  latitude: number | null;
  longitude: number | null;
  spacesize: number | null;
  spacesizeunit: string;
  fencing: string;
  fencingtype: string;
  fencingheight: number | null;
  escape_proof: string;
  dog_size: number[];
  activities: number[];
  amenities: number[];
  thingstoconsider: number[];
  space_rules: string[];
  propertyotherpets: 0 | 1 | null;
  propertyotherpetsvisibility: 0 | 1 | null;
  propertyotherpetsdetails: string;
  propertypeople: 0 | 1 | null;
  propertypeoplevisibility: 0 | 1 | null;
  propertypeopledetails: string;
  suranimals: 0 | 1 | null;
  suranimalsdetails: string;
  surpeople: 0 | 1 | null;
  surpeopledetails: string;
  contactlessentry: 0 | 1 | null;
  accessinstructions: string;
  booking_instruction: string;
  hourrate: number | null;
  additional_price: number | null;
  maxdogs: number | null;
  timeperbooking: string;
  gap_between_bookings: number | null;
  advance_booking_hours: number | null;
  host_notification: 0 | 1 | null;
  photos: SpacePhoto[];
}

export interface Option<V = string | number> {
  value: V;
  label: string;
}

export interface SpaceEditData {
  id: number;
  space_no: number | null;
  host: { id: number; name: string } | null;
  isdraft: boolean;
  values: SpaceForm;
  options: {
    activities: Option<number>[];
    amenities: Option<number>[];
    thingstoconsider: Option<number>[];
    fencing: string[];
    fencingtype: string[];
    streetTypes: string[];
    fenceheight: Option<number>[];
    spacesizeunit: Option<string>[];
    dog_size: Option<number>[];
    timeperbooking: Option<string>[];
    gap_between_bookings: Option<number>[];
    state: string[];
  };
  rules: { photo_min: number; photo_max: number; max_dogs_min: number };
  updated: string | null;
}

/** One stored block, as the app stores it (sent back unchanged so the app's checks see it as untouched). */
export interface CalendarEntry {
  order?: number | string;
  /** '1' once, '2' repeats every week on that weekday. */
  allday?: string | number;
  specialdate: string;
  start_date?: string;
  end_date?: string;
  start_time?: string;
  end_time?: string;
  /** 1 = closed the whole day. */
  mark_as_close?: number;
  /** 0 = a range of days (start_date to end_date). */
  issingleday?: number;
  updatetime?: string;
  source?: string;
}

export interface WorkingHours {
  start_time: Record<string, string[]>;
  end_time: Record<string, string[]>;
}

export interface CalendarEditor {
  working_hours: WorkingHours;
  first_available_date: string | null;
  blocks: { index: number; entry: CalendarEntry; from_old_site: boolean }[];
}
export interface CalendarBlockPage {
  rows: { key: string; index: number; added: boolean; fromOldSite: boolean; date: string; when: string; hours: string; repeat: string | null }[];
  pagination: ServerPagination;
  total: number;
  all_count: number;
  ahead: number;
}
export interface CalendarWeek {
  rows: { day: string; short: string; windows: string; duration: string; label: string; segments: { left: number; width: number }[] }[];
  hours: string; open_days: number;
}
export interface CalendarGrid {
  title: string; previous_month: string; next_month: string; this_month: string;
  weeks: ({ day: number; date: string; label: string; closed: boolean; blocked: boolean; partial: boolean; past: boolean; today: boolean; booked: number; tag: string | null } | null)[][];
}
export interface SpaceCalendar {
  has_row: boolean; today: string; current_month: string; zone: string | null; first_available_date: string | null;
  working_hours: WorkingHours; weekly: CalendarWeek; block_page: CalendarBlockPage; bookable_from: string;
}

export interface SpaceBooking {
  id: number;
  booking_id: string;
  booking_date: string;
  checkin_time: string;
  checkout_time: string;
  status: string;
  status_label: string;
  guest: { id: number; name: string } | null;
}

export type BookingsWhen = 'upcoming' | 'past' | 'all';

export interface SpaceBookings {
  pagination?: ServerPagination;
  rows: SpaceBooking[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
  sides: { upcoming: number; past: number; all: number };
  today: string;
  notice: string | null;
}

export interface CalendarSave {
  working_hours: WorkingHours;
  special_working_hours: CalendarEntry[];
  first_available_date: string | null;
  remove_live_block_dates?: string[];
}

export type ReviewVisibility = 'all' | 'shown' | 'hidden';
/** space = guests about this space; guests = this space's host about the guests and dogs of its bookings. */
export type ReviewSide = 'space' | 'guests';

export interface SpaceReviews {
  pagination?: ServerPagination;
  about: ReviewSide;
  rows: Review[];
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
  summary: {
    all: number;
    shown: number;
    hidden: number;
    rating: number | null;
    sides: Record<ReviewSide, number>;
    stored_rating: number | null;
    stored_reviews: number;
  };
  notice: string | null;
}

export interface HistoryChange {
  field: string;
  label: string;
  from: string | null;
  to: string | null;
  /** The entries of each side when the field is a list. */
  from_list?: string[];
  to_list?: string[];
  from_space_time?: string | null;
  to_space_time?: string | null;
}

export interface HistoryEntry {
  changed_fields?: string;
  id: number;
  /** "app": UTC; "old_site": Sydney wall clock. */
  when: string | null;
  when_space_time?: string | null;
  action: string;
  action_label: string;
  who: { id: number | null; name: string; role: string };
  summary: string;
  changes: HistoryChange[];
}

export type HistorySource = 'app' | 'old_site';

export interface SpaceHistory {
  pagination?: ServerPagination;
  source: HistorySource;
  rows: HistoryEntry[];
  /** null for the old site's log: it is not counted (no index), `has_more` says if a next page exists. */
  total: number | null;
  has_more?: boolean;
  page: number;
  per_page: number;
  total_pages: number | null;
  notice: string | null;
  actions: { value: string; label: string }[];
}

/** One entry of the site's space log (the old admin's Space logs page). */
export interface SpaceLogRow {
  id: number;
  /** Sydney wall clock, as the old site wrote it. */
  when: string | null;
  kind: string;
  summary: string;
  changed: string;
  device: string;
  who: { id: number | null; name: string; role: string };
  space: { id: number | null; number: number | null; name: string };
}
export interface SpaceLogList extends ListResult<SpaceLogRow> {
  notice: string | null;
}

export const spacesApi = {
  /** The site log's space entries, newest first, with the exact filtered count. */
  logs: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<SpaceLogList>('/spaces/logs', { params, signal }),
  newData: (signal?: AbortSignal) => http.get<SpaceEditData>('/spaces/new', { signal }),
  ownerOptions: (params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) => http.get<ListResult<{ id: number; label: string; detail: string }>>('/spaces/new/owners', { params, signal }),
  create: (body: SpaceForm & { owner_id: number; isdraft: boolean; acknowledge: boolean; client_request_id: string }) => http.post<{ id: number; isdraft: boolean; warnings: string[] }>('/spaces', body),
  mapConfig: (signal?: AbortSignal) => http.get<{ key: string }>('/spaces/map-config', { signal }),
  list: (params: Params, signal?: AbortSignal) => http.get<ListResult<SpaceRow> & { notice: string | null }>('/spaces', { params, signal }),
  one: (id: Id, signal?: AbortSignal) => http.get<SpaceRecord>(`/spaces/${id}`, { signal }),
  editData: (id: Id, signal?: AbortSignal) => http.get<SpaceEditData>(`/spaces/${id}/edit`, { signal }),
  save: (id: Id, form: SpaceForm & { reason?: string }) => http.put<{ changed: boolean; fields?: string[]; photos_removed?: number; warnings?: string[] }>(`/spaces/${id}`, form),
  /** One photo; it joins the space when the form is saved (as in the app). 90 s like the app's per-photo limit. */
  uploadPhoto: (id: Id, file: File) => {
    const body = new FormData();
    body.append('photo', file);
    return http.post<SpacePhoto>(`/spaces/${id}/photos`, body, { timeoutMs: 90_000 });
  },
  uploadNewPhoto: (ownerId: number, file: File) => {
    const body = new FormData();
    body.append('photo', file);
    return http.post<SpacePhoto>(`/spaces/new/photos/${ownerId}`, body, { timeoutMs: 90_000 });
  },
  placeFromPostcode: (postcode: string, suburb: string) => http.get<{ latitude: number; longitude: number; suburb: string | null }>('/spaces/postcode-place', { params: { postcode, suburb } }),
  calendar: (id: Id, signal?: AbortSignal) => http.get<SpaceCalendar>(`/spaces/${id}/calendar`, { params: { view: 'summary' }, signal }),
  calendarEditor: (id: Id) => http.get<CalendarEditor>(`/spaces/${id}/calendar`, { params: { view: 'edit' } }),
  calendarBlocks: (id: Id, params: Record<string, string | number>, draft: { added: CalendarEntry[]; removed_indexes: number[] } | null, signal?: AbortSignal) =>
    /* The preview only reads: it lists the blocks with the unsaved ones included. Quiet, so the
       request layer never reports it as a save ("Blocked dates" in a success toast); a failure is
       shown in the list's own place. */
    draft ? http.post<CalendarBlockPage>(`/spaces/${id}/calendar/blocks/preview`, draft, { params, signal, quiet: true }) : http.get<CalendarBlockPage>(`/spaces/${id}/calendar/blocks`, { params, signal }),
  calendarBookings: (id: Id, params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<SpaceBookings>(`/spaces/${id}/calendar/bookings`, { params, signal }),
  calendarMonth: (id: Id, month: string, signal?: AbortSignal) =>
    http.get<{ grid: CalendarGrid; month: string; days: { date: string; upcoming: number; completed: number; cancelled: number }[] }>(`/spaces/${id}/calendar/month`, { params: { month }, signal }),
  saveCalendar: (id: Id, body: CalendarSave) => http.put<{ created: boolean }>(`/spaces/${id}/calendar`, body),
  setActive: (id: Id, active: boolean) => http.patch<StatusChange>(`/spaces/${id}/status`, { active }),
  deletion: (id: Id, signal?: AbortSignal) => http.get<SpaceDeletionPreview>(`/spaces/${id}/deletion`, { signal }),
  remove: (id: Id) => http.post<{ id: number; photos_removed: number; photos_note: string | null; warnings: string[] }>(`/spaces/${id}/delete`, { confirm: 'DELETE' }),
  reviews: (id: Id, params: { about: ReviewSide; page: number; per_page: number; visibility: ReviewVisibility }, signal?: AbortSignal) =>
    http.get<SpaceReviews>(`/spaces/${id}/reviews`, { params, signal }),
  history: (id: Id, params: { page: number; per_page: number; source: HistorySource; action?: string }, signal?: AbortSignal) =>
    http.get<SpaceHistory>(`/spaces/${id}/history`, { params: Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')), signal }),
  /** Exactly the list's filters, search and order; paging is left out. */
  exportCsv: (params: Params) => {
    const { page: _page, per_page: _perPage, ...rest } = params;
    return http.download('/spaces/export.csv', { params: rest });
  },
};

export const spaceKeys = {
  all: ['spaces'] as const,
  list: (key: string) => ['spaces', 'list', key] as const,
  logs: (key: string) => ['spaces', 'logs', key] as const,
  one: (id: Id) => ['spaces', 'one', id] as const,
  edit: (id: Id) => ['spaces', 'edit', id] as const,
  calendar: (id: Id) => ['spaces', 'calendar', id] as const,
  calendarMonth: (id: Id, month: string) => ['spaces', 'calendar-month', id, month] as const,
  calendarBookings: (id: Id, key: string) => ['spaces', 'calendar-bookings', id, key] as const,
  deletion: (id: Id) => ['spaces', 'deletion', id] as const,
  reviews: (id: Id, key: string) => ['spaces', 'reviews', id, key] as const,
  history: (id: Id, key: string) => ['spaces', 'history', id, key] as const,
};

/**
 * Every status a space can have: the words the server sends as status_label, and the colour of the
 * badge, the list row and the colour key (owner, 3 Dec 2026: each status its own colour). A draft is blue,
 * being set up, the same blue as a dog draft: one word, one colour on every screen.
 */
export const SPACE_STATUS: Record<SpaceStatus, StatusDef> = {
  live: { label: 'Live', tone: 'success' },
  draft: { label: 'Draft', tone: 'info' },
  inactive: { label: 'Switched off', tone: 'danger' },
  no_calendar: { label: 'No opening hours', tone: 'warning' },
};

export const STATUS_TONE: Record<SpaceStatus, RowTone> = {
  live: SPACE_STATUS.live.tone,
  draft: SPACE_STATUS.draft.tone,
  inactive: SPACE_STATUS.inactive.tone,
  no_calendar: SPACE_STATUS.no_calendar.tone,
};
