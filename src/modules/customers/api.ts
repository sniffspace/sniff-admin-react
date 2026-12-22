import { http } from '@/lib/http';
import type { Flag, Id, ListResult, StatusDef } from '@/types';

/**
 * How the real details (email, mobile, surname) were read from the Laravel store:
 * ok, unavailable (store not set up / not answering), missing (no row for this
 * person there) or unreadable (a value did not decrypt). A value that cannot be
 * read is null - never a masked copy standing in for a real one.
 *
 * `masked` is different: this session has not entered its access code, so the
 * screen is showing the masked copies the database itself holds (the old admin's
 * own behaviour). The value is the mask, not a real one.
 */
/* 'pending': after the access code, still being read by the server - the masked copy shows for a moment. */
export type IdentityState = 'masked' | 'pending' | 'ok' | 'unavailable' | 'missing' | 'unreadable';

export interface CustomerRow {
  id: Id;
  firstname: string;
  lastname: string | null;
  email: string | null;
  mobile: string | null;
  identity: IdentityState;
  state: string;
  account_type: 'dog' | 'space' | 'both' | null;
  account_label: string;
  user_type: 'business' | 'personal';
  sign_in: 'Email code' | 'Google' | 'Facebook' | 'Apple';
  active: Flag;
  deleted: boolean;
  deletion_permanent_at: string | null;
  verified: boolean;
  flags: Record<'mobileverification' | 'emailverification' | 'idverification' | 'isgreenidverified', Flag>;
  is_2fa_enable: Flag;
  newsletter: boolean;
  profile_completed: boolean;
  created_date: string | null;
  last_login_time: string | null;
}

export interface UserOverviewRow extends CustomerRow {
  guest_bookings?: number;
  space_bookings?: number;
  guest_wallet_cents?: number | null;
  host_wallet_cents?: number | null;
  user_status?: 'verified' | 'unverified' | 'suspended' | 'deleted';
  dog_count?: number | null;
  dogs?: Array<{ id: Id; name: string; dogid: number | null }>;
  spaces?: Array<{ id: Id; name: string; space_no: number | null; status: 'active' | 'disabled'; bookings: number }>;
  space_status?: string;
}

export interface UsersSummary {
  total: number;
  joined_this_month: number;
  growth_this_month_pct: number | null;
  verified: number;
  unverified: number;
  guest_wallet_cents: number | null;
  guest_wallet_users: number | null;
  host_wallet_cents: number | null;
  host_wallet_users: number | null;
}

export type VisitRole = 'guest' | 'host';
export interface UpcomingVisit {
  id: Id;
  booking_id: string;
  space_id: Id | null;
  space_name: string;
  start_local: string;
  end_local: string;
  time_zone: string;
}

export interface CustomerDetail extends CustomerRow {
  suburb: string;
  postcode: string;
  gender: string | null;
  business_name: string;
  abn: string;
  profile_completed_at: string | null;
  updated_date: string | null;
}

/** What the edit page sends (the app's Personal Details fields + myAdmin's business name). */
export interface CustomerEdit {
  firstname: string;
  lastname: string;
  mobile: string;
  state: string;
  account_type: 'dog' | 'space' | 'both';
  user_type: '1' | '2';
  abn: string;
  business_name: string;
}

export interface CustomerCreateOptions {
  limits: { name: number; firstname_bytes: number; email: number; mobile: number; business_name: number; abn: number };
  states: { value: string; label: string }[];
  blocked_words: { name: string[]; free_text: string[] };
}

export interface NewCustomer extends CustomerEdit {
  email: string;
  is_newsletter: 0 | 1;
}

export type FlagColumn = 'active' | 'emailverification' | 'mobileverification' | 'idverification' | 'isgreenidverified';

export interface FlagMeta {
  label: string;
  on: string;
  off: string;
  offEffect?: string;
}

export interface CustomerRecord {
  customer: CustomerDetail;
  counts: {
    dogs: { total: number; active: number };
    spaces: { total: number; live: number };
    bookings_as_guest: { upcoming: number; cancelled: number; completed: number };
    bookings_as_host: { upcoming: number; cancelled: number; completed: number };
  };
  flag_meta: Record<FlagColumn, FlagMeta>;
  /** The two wallet balances in cents, sent only to an admin who may read finance; null where the account has no such side. */
  wallets?: { guest_cents: number | null; host_cents: number | null };
  /** False while this session is showing the masked copies (no access code yet). */
  identity_revealed: boolean;
  notice: string | null;
}

export type BulkAction = 'activate' | 'deactivate';
export interface BulkResult {
  action: BulkAction;
  changed: number;
  unchanged: number;
  failed: number;
  results: { id: Id; ok: boolean; unchanged: boolean; message: string }[];
}

export type MessageChannel = 'email' | 'sms' | 'cron';
export interface MessageRow {
  id: number;
  /** Sydney time, shown as stored. */
  at: string | null;
  space_time?: string | null;
  title: string;
  detail: string;
  status: 'sent' | 'failed';
  error: string;
}
export interface MessagePage {
  channel: MessageChannel;
  rows: MessageRow[];
  next_before: number | null;
}

export interface DeletionBooking {
  booking_id: number;
  date: string;
  checkin_time: string;
  space_name: string;
  role: 'guest' | 'host';
  other_party: string;
}
export interface DeletionPreview {
  state: 'active' | 'scheduled' | 'purged';
  deletion_permanent_at: string | null;
  removal_day: string | null;
  grace_days: number;
  can_delete: boolean;
  blockers: { bookings: DeletionBooking[]; wallet_cents: number };
  will_remove: { dogs: number; spaces: number };
}
export type DeleteMode = 'grace' | 'now';

export interface SessionRow {
  id: number;
  device: string;
  /** Where the person is signed in: the website or the phone app. */
  kind?: 'web' | 'app';
  /** The last characters of the device id, enough to tell two of the same phone apart. */
  device_ref: string;
  active: boolean;
  last_active_at: string | null;
  first_seen: string | null;
  expires_at: string | null;
}

export type BankInput = Record<'account_holder_name' | 'bank_name' | 'bsb_code' | 'account_number' | 'confirm_account_number', string>;
export interface BankRow {
  id: number;
  is_default: boolean;
  method: string;
  identity: IdentityState;
  account_holder_name: string | null;
  bank_name: string | null;
  bsb_code: string | null;
  account_number: string | null;
  added: string | null;
}

type Params = Record<string, string | number | string[]>;

export const customersApi = {
  createOptions: (signal?: AbortSignal) => http.get<CustomerCreateOptions>('/customers/create-options', { signal }),
  create: (body: NewCustomer) => http.post<{ id: number }>('/customers', body, { quiet: true }),
  list: (params: Params, signal?: AbortSignal) =>
    http.get<ListResult<UserOverviewRow> & { notice: string | null; identity_revealed: boolean; summary?: UsersSummary; registration_url?: string | null }>(
      '/customers', { params: { ...params, overview: 1 }, signal },
    ),
  upcoming: (id: Id, role: VisitRole, page: number, spaceId?: Id, signal?: AbortSignal) =>
    http.get<ListResult<UpcomingVisit>>(`/customers/${id}/upcoming`, {
      params: { role, page, per_page: 5, ...(spaceId == null ? {} : { space_id: spaceId }) }, signal,
    }),
  one: (id: Id, signal?: AbortSignal) => http.get<CustomerRecord>(`/customers/${id}`, { signal }),
  update: (id: Id, body: Partial<CustomerEdit>) => http.put<{ id: Id; changed: (keyof CustomerEdit)[] }>(`/customers/${id}`, body),
  /** Only the account switch: verification is done by the customer in the app. */
  setActive: (id: Id, active: Flag) => http.patch<CustomerRow>(`/customers/${id}/flags`, { active }),
  bulk: (action: BulkAction, ids: Id[]) => http.post<BulkResult>('/customers/bulk', { action, ids }),
  /** Exactly the list's filters, search and order; paging is left out. */
  exportCsv: (params: Params) => {
    const { page: _page, per_page: _perPage, ...rest } = params;
    return http.download('/customers/export.csv', { params: { ...rest, overview: 1 } });
  },
  messages: (id: Id, channel: MessageChannel, before?: number, signal?: AbortSignal) =>
    http.get<MessagePage>(`/customers/${id}/messages`, { params: { channel, before }, signal }),
  sessions: (id: Id, signal?: AbortSignal) => http.get<{ rows: SessionRow[]; active: number }>(`/customers/${id}/sessions`, { signal }),
  /** One device (sessionId) or every device (none). */
  signOut: (id: Id, sessionId?: number) => http.post<{ ended: number }>(`/customers/${id}/sessions/sign-out`, sessionId ? { session_id: sessionId } : {}),
  /** Opening this is recorded in the activity log on the server. */
  saveBank: (id: Id, bankId: Id | undefined, body: BankInput) => bankId
    ? http.put<{ id: Id }>(`/customers/${id}/bank/${bankId}`, body)
    : http.post<{ id: Id }>(`/customers/${id}/bank`, body),
  bank: (id: Id, signal?: AbortSignal) =>
    http.get<{ rows: BankRow[]; wallet_cents: number; notice: string | null; identity_revealed: boolean }>(`/customers/${id}/bank`, { signal }),
  deletion: (id: Id, signal?: AbortSignal) => http.get<DeletionPreview>(`/customers/${id}/deletion`, { signal }),
  remove: (id: Id, mode: DeleteMode) => http.post<{ id: Id; mode: DeleteMode; removal_day: string }>(`/customers/${id}/delete`, { mode, confirm: 'DELETE' }),
  restore: (id: Id) => http.post<{ id: Id }>(`/customers/${id}/restore`),
};

export const customerKeys = {
  createOptions: ['customers', 'create-options'] as const,
  all: ['customers'] as const,
  list: (key: string) => ['customers', 'list', key] as const,
  upcoming: (id: Id, role: VisitRole, page: number, spaceId?: Id) => ['customers', 'upcoming', id, role, spaceId, page] as const,
  one: (id: Id) => ['customers', 'one', id] as const,
  messages: (id: Id, channel: MessageChannel) => ['customers', 'messages', id, channel] as const,
  deletion: (id: Id) => ['customers', 'deletion', id] as const,
  sessions: (id: Id) => ['customers', 'sessions', id] as const,
  bank: (id: Id) => ['customers', 'bank', id] as const,
};

/** Every status a customer can have: the word on its badge and the colour of the badge and the list row (owner, 3 Dec 2026). */
export const CUSTOMER_STATUS = {
  active: { label: 'Active', tone: 'success' },
  deactivated: { label: 'Deactivated', tone: 'neutral' },
  deleted: { label: 'Deleted', tone: 'danger' },
} as const satisfies Record<string, StatusDef>;

/**
 * A customer's status. Deleted wins over the on/off switch, exactly as in the list's Status filter.
 *
 * @param {Pick<CustomerRow, 'deleted' | 'active'>} c - The customer.
 * @returns {StatusDef} The status's word and colour.
 */
export const customerStatus = (c: Pick<CustomerRow, 'deleted' | 'active'>): StatusDef =>
  CUSTOMER_STATUS[c.deleted ? 'deleted' : c.active === '1' ? 'active' : 'deactivated'];

/** What to show where a real value could not be read - never a masked copy. */
export const unreadableText = (state: IdentityState): string =>
  state === 'masked'
    ? 'Hidden'
    : state === 'missing'
      ? 'Not in the sign-in service'
      : state === 'unreadable'
        ? 'Could not be read'
        : 'Not available';
