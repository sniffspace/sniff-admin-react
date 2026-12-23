import type { ChatMessage } from '@/modules/chat/api';
import { http } from '@/lib/http';
import type { BadgeTone, Id, ListResult, StatusDef } from '@/types';

export type BookingStatus = 'upcoming' | 'completed' | 'cancelled' | 'other';
export type PaymentKind = 'card' | 'paypal' | 'wallet' | 'free' | 'unknown';
export type CancelledBy = 'guest' | 'host' | 'admin' | 'unknown';

/** masked = no access code yet (the booking's stored masked copies); the rest after one. */
/* 'pending': after the access code, still being read by the server - the masked copy shows for a moment. */
export type BookingIdentityState = 'masked' | 'pending' | 'ok' | 'unavailable' | 'missing' | 'unreadable';

export interface BookingPerson {
  id: number;
  name: string;
  email: string | null;
  identity: BookingIdentityState;
}

/** Who bought a gift card: the guest, an admin (a card issued from the admin), another account, or a buyer without one. */
export interface GiftCardBuyer {
  kind: 'guest' | 'admin' | 'account' | 'no_account';
  id: number | null;
  /** First name and masked surname (in full on a booking's own page after the access code); null when not recorded. */
  name: string | null;
}

/** The gift card that paid for a booking, and what the card's own history records for that booking. */
export interface BookingGiftCard {
  kind: 'gift';
  label: string;
  /** The booking's own record of what the card paid. */
  amount_cents: number;
  /** missing = the booking names a card that is not there; code is masked in every list. */
  card: { id: number | null; code: string | null; bought_by: GiftCardBuyer | null; missing: boolean };
  /** What the card's history records for this booking: used from it, and put back on it; null = nothing recorded. */
  history: { used_cents: number; restored_cents: number } | null;
  /** True when the booking's amount is what the card's history says this booking used. */
  matches: boolean;
}

/** A coupon (or a discount rule) behind a booking's discount. */
export interface BookingCoupon {
  kind: 'coupon';
  label: string;
  amount_cents: number;
  title: string;
}

export type BookingDiscount = BookingGiftCard | BookingCoupon;

export interface BookingRow {
  id: Id;
  code: string;
  space: { id: number | null; name: string };
  guest: BookingPerson | null;
  host: BookingPerson | null;
  /** The visit's own day (the space's calendar). */
  date: string | null;
  from: string;
  to: string;
  zone: string;
  status: BookingStatus;
  status_label: string;
  cancelled_by: CancelledBy | null;
  total_cents: number;
  discount_cents: number;
  /** The gift card or coupon behind discount_cents; null when the booking had no discount. */
  discount?: BookingDiscount | null;
  paid_cents: number;
  wallet_cents: number;
  payment: PaymentKind;
  payment_label: string;
  dogs: number;
  /** Sydney time, shown as stored. */
  booked: string | null;
  booked_space_time?: string | null;
  invited_friends: boolean;
  joined: { id: number; code: string | null } | null;
  guest_reviewed: boolean;
  host_reviewed: boolean;
}

export type BookingStatusTab = { key: '' | Exclude<BookingStatus, 'other'>; label: string; count: number };

export interface BookingList extends ListResult<BookingRow> {
  status_tabs: BookingStatusTab[];
  counts: Record<BookingStatus, number>;
  all_count: number;
  identity_revealed: boolean;
  notice: string | null;
}

/* CHANGE-2826 - the booking calendar: a month of counts, then one day's bookings. */
export interface CalendarDayCount {
  date: string;
  upcoming: number;
  completed: number;
  cancelled: number;
}
export interface CalendarCount { key: Exclude<BookingStatus, 'other'>; label: string; count: number }
export interface CalendarMonth {
  navigation: { title: string; previous_month: string | null; next_month: string | null; today_month: string; default_day: string };
  weeks: CalendarMonth['cells'][];
  cells: ({ date: string; number: number; counts: CalendarCount[]; label: string; outside_range: boolean } | null)[];
  status_tabs: BookingStatusTab[];
  month: string;
  days: CalendarDayCount[];
  totals: { upcoming: number; completed: number; cancelled: number };
  /** Today on the site clock (Sydney), as a day key. */
  today: string;
}
export interface CalendarDay {
  status_tabs: BookingStatusTab[];
  status_counts: CalendarCount[];
  shown: number;
  date: string;
  rows: BookingRow[];
  total: number;
  /** More bookings than the panel holds - the list page, filtered to the day, has them all. */
  truncated: boolean;
  identity_revealed: boolean;
  notice: string | null;
}

export type HistorySource = 'status' | 'reschedule' | 'activity';
export interface BookingHistoryPage {
  rows: { key: string; label: string; at: string | null; space_time?: string | null; category: string; detail: string; amount_cents: number | null; visit?: { date: string; from: string; to: string } | null }[];
  next_cursor: string | null;
}

export interface PriceLine {label: string; cents:number}
export interface CustomerPriceSummary {
  rows: (PriceLine & {included:boolean})[];
  subtotal_cents: number | null;
  discount: PriceLine | null;
  total_cents: number;
  host_earnings_cents: number;
  platform_fees: {commission_percent:number;commission_cents:number;guest_fee_cents:number;total_cents:number};
  /**
   * The actual profit, sent with the booking's own page and the refund popup's quote: SniffSpace's fees less what the payment provider
   * charged. `none` = no card or PayPal payment; `pending` = the fee is not synced yet; `unavailable` = this
   * database has no payment-fee fields. The two amounts are null until the fee is known.
   */
  profit?: { state: 'synced' | 'none' | 'pending' | 'unavailable'; provider_fee_cents: number | null; profit_cents: number | null };
}
export interface ProviderMoney {value: string; currency: string}
export interface BookingPayment {
  source: 'provider' | 'booking'; provider: string; message?: string; status?: string; reference?: string; order?: string;
  intent?: string; charge?: string; method?: string; created?: string; amount?: ProviderMoney; captured?: ProviderMoney;
  created_space_time?: string | null;
  refunded?: ProviderMoney; net?: ProviderMoney; fee?: ProviderMoney; recorded_reference: string | null;
  recorded_paid: string | number | null; recorded_wallet: string | number | null;
  transactions?: {reference:string; status:string; amount:ProviderMoney | null}[];
}
export interface BookingRecord {
  history_mode?: 'paged';
  booking: {
    id: number;
    code: string;
    status: BookingStatus;
    status_label: string;
    date: string | null;
    from: string;
    to: string;
    zone: string;
    booked: string | null;
    completed: string | null;
    booked_space_time?: string | null;
    completed_space_time?: string | null;
    comment: string;
    adults: number | null;
    adult_names: string;
    kids: number;
    invited_friends: boolean;
    joined: { id: number; code: string | null } | null;
  };
  space: { id: number | null; name: string; address: string; listed: boolean };
  guest: (BookingPerson & { mobile: string | null }) | null;
  host: (BookingPerson & { mobile: string | null }) | null;
  money: {
    price_summary?: CustomerPriceSummary;
    booking_amount_cents?: number;
    total_payable_cents?: number;
    liable?: string | null;
    discount_offer?: { value: number; percentage: boolean; label: string } | null;
    total_cents: number;
    guest_fee_cents: number;
    commission_cents: number;
    dog_fee_cents: number;
    gst_cents: number;
    discount_cents: number;
    discount_title: string;
    discount_kind: 'coupon' | 'gift' | null;
    discount_host_pays: boolean;
    paid_cents: number;
    wallet_cents: number;
    other_cents: number;
    payment: PaymentKind;
    payment_label: string;
    payment_reference: string;
    host_earns_cents: number;
    gift_card_cents: number;
    /** The card that paid, with its history; null when no gift card was used. */
    gift_card?: BookingGiftCard | null;
    sniffspace_keeps_cents: number;
  };
  cancellation: { by: CancelledBy; by_label: string; who: BookingPerson | null; reason: string } | null;
  dogs: {
    id: number;
    dog_id: number | null;
    name: string;
    gender: string;
    size: string;
    weight: string;
    desexed: string;
    cost_cents: number | null;
    photo: string | null;
    vaccination_on_file: boolean;
  }[];
  timeline: { id: number; status: BookingStatus; label: string; amount_cents: number; at: string | null; space_time?: string | null }[];
  reschedules: { id: number; date: string | null; from: string; to: string; at: string | null; space_time?: string | null }[];
  reviews: {
    id: number;
    kind: 'space' | 'guest' | 'dog';
    kind_label: string;
    rating: number | null;
    text: string;
    visible: boolean;
    anonymous: boolean;
    created: string | null;
    created_space_time?: string | null;
    author: BookingPerson | null;
    dog: { id: number; name: string } | null;
  }[];
  wallet: { id: number; person: BookingPerson | null; type: 'credit' | 'debit'; description: string; amount_cents: number; balance_cents: number; day: string | null; created_space_time?: string | null }[];
  host_ledger: { id: number; person: BookingPerson | null; type: 'credit' | 'debit'; description: string; amount_cents: number; balance_cents?: number | null; paid_out: boolean; paid_day: string | null; day: string | null; created_space_time?: string | null; paid_space_time?: string | null }[];
  linked: { id: number; code: string; relation: 'joined' | 'friend'; status: BookingStatus; status_label: string; guest: BookingPerson | null; total_cents: number }[];
  invitations: { id: number; name: string; email: string; accepted: boolean }[];
  chat: { messages: number; last_at: string | null; last_space_time?: string | null };
  /** A refund from an admin cancellation: to send by hand / sent / none. Null when an admin did not cancel it. */
  refund: BookingRefund | null;
  actions: { can_cancel: boolean };
  identity_revealed: boolean;
  notice: string | null;
}

export type RefundState = 'to_send' | 'sent' | 'none' | 'unavailable';
export type RefundMethod = 'bank' | 'card' | 'paypal' | 'credit';

export interface BookingRefund {
  state: RefundState;
  state_label: string;
  amount_cents: number;
  /** Sydney time, shown as stored. */
  cancelled_at?: string | null;
  cancelled_space_time?: string | null;
  cancelled_by?: { id: number | null; name: string } | null;
  side?: CancelSide | null;
  refund_rule_cents?: number | null;
  gift_card_restored_cents?: number;
  /** at_cancel: credited to the guest's SniffBank when the booking was cancelled (owner, 26 Nov 2026). */
  sent?: { method: RefundMethod; method_label: string; reference: string; note: string; amount_cents: number; by: string; at: string; space_time?: string | null; at_cancel?: boolean } | null;
  closed?: { reason: string; was_cents: number; by: string; at: string } | null;
}

export type CancelSide = 'guest' | 'host';
export type HostEntryKind = 'none' | 'late_guest_credit' | 'late_host_debit' | 'completed_reversal';

export interface CancelTarget {
  id: number;
  code: string;
  status: string;
  status_label: string;
  completed: boolean;
  timing: 'before' | 'started' | 'unknown';
  within_three_hours: boolean;
  minutes_before_start: number | null;
  refund: { rule_cents: number; gift_card_cents: number; wallet_cents: number; cap_cents: number; gift_card_used_cents: number; rule_note: string };
  host: { kind: HostEntryKind; type: 'c' | 'd' | null; amount_cents: number; description: string; note: string };
  role: 'main' | 'friend';
  guest: { id: number; name: string; email: string | null } | null;
  space_name: string;
  date: string | null;
  from: string;
  to: string;
  payment_method: string;
  /**
   * The app's own Price Summary for this booking, in cents, worked out by the server from
   * the booking row with the same derivation as the booking's page. `total_cents` is the
   * breakdown's total before any discount ("Total (AUD)"); `paid_cents` is what the guest
   * really paid ("Total Order Value (AUD)").
   */
  paid: {
    booking_cents: number;
    dog_fee_cents: number;
    total_cents: number;
    guest_fee_cents: number;
    discount_cents: number;
    discount_title: string;
    discount_kind: 'gift' | 'coupon' | null;
    discount_host_pays: boolean;
    paid_cents: number;
    wallet_cents: number;
    other_cents: number;
    host_earns_cents: number;
    commission_cents: number;
    sniffspace_keeps_cents: number;
  };
}

export interface CancelPreview {
  side: CancelSide;
  fingerprint: string;
  bookings: CancelTarget[];
  notice: string | null;
}

export interface CancelBody {
  side: CancelSide;
  reason: string;
  /** Per booking row id, in cents, only where the admin changed the rule's amount. */
  refunds: Record<string, number>;
  host_change: boolean;
  fingerprint: string;
}

export interface CancelResult {
  side: CancelSide;
  bookings: { id: number; code: string; refund_cents: number; gift_card_restored_cents: number; wallet_credit_cents: number; wallet_balance_cents: number | null; host_entry: { kind: HostEntryKind; type: 'c' | 'd'; amount_cents: number } | null; completed_log_row_replaced: boolean }[];
}

/** Crediting the host with no refund to the guest (docs/ADMIN-MONEY-ACTIONS-CONCEPT.md, shape 1). */
export interface HostCreditDescription {
  key: string;
  /** When live last wrote this wording, newest first. */
  seen: string;
  text: string;
}

export interface HostCreditPreview {
  booking: { id: number; code: string; space_id: number; space_name: string; status: string };
  host: { id: number; balance_cents: number; last_row_id: number };
  /** The host's share less what the host already holds for this visit, the share itself, and the booking's total as the ceiling. */
  amount: { proposed_cents: number; share_cents?: number; held_cents?: number; held_unclear?: boolean; max_cents: number; paid_cents: number };
  descriptions: HostCreditDescription[];
  already_credited: { row_id: number; amount_cents: number; description: string; created_date: string } | null;
  guest_untouched: boolean;
  sends_nothing: boolean;
}

export interface HostCreditResult {
  row_id: number;
  code: string;
  host_id: number;
  amount_cents: number;
  balance_cents: number;
  description: string;
}

export type CancelSettlementMode = 'none' | 'guest_credit' | 'host_debit_guest_credit';

/** Server-quoted ledger changes for one visit in the cancellation. */
export interface CancelOnlyTarget {
  wallet_credit_cents: number | null;
  /** A gift card's share of the refund, which goes back onto the card, never into the wallet. */
  gift_card_cents?: number | null;
  host_debit_cents: number | null;
  guest_credit_note?: string | null;
  gift_card_note?: string | null;
  host_debit_note?: string | null;
  id: number;
  code: string;
  role: 'main' | 'friend';
  status: string;
  status_label: string;
  completed: boolean;
  space_name: string;
  guest_name: string;
  date: string | null;
  from: string;
  to: string;
  /** Whether a completed visit's own log row becomes the cancellation, or a new row is added. */
  log_row_action: 'replaces_completed_row' | 'inserts_cancel_row';
}

export interface CancelOnlyPreview {
  settlement_quotes: Record<Exclude<CancelSettlementMode, 'none'>, string | null>;
  bookings: CancelOnlyTarget[];
  moves_money: boolean;
  sends_nothing: boolean;
  /** Who is emailed that the booking is cancelled, and whether sending is switched off right now. */
  emails_to?: ('guest' | 'host')[];
  emails_blocked?: boolean;
}

export interface CancelOnlyResult {
  settlement_mode: CancelSettlementMode;
  settlement_note: string;
  automatic_credit: boolean;
  side: CancelSide;
  moved_money: boolean;
  /** What happened to the cancellation emails, in the server's words. */
  email_note?: string;
  bookings: { id: number; code: string; was: string; log_row: number; replaced_completed_row: boolean; gift_card_cents?: number }[];
}

/** One side of a refund: how much, which way, and the words written onto the ledger. */
export interface LedgerSide {
  last_row_id?: number;
  amount_cents: number;
  direction: 'c' | 'd';
  description: string;
}

export type CreditTarget = { side: 'guest' | 'host'; row: number; bookingId?: number };
export interface DebitQuote { credit_cents: number; debited_cents: number; remaining_cents: number; balance_cents: number; max_cents: number; description: string }
interface RefundQuoteSide { account_id?: number; last_row_id?: number; posted_cents?: number; credits?: { id: number; amount_cents: number }[]; balance: number; amount: number; recorded: boolean; description: string; share_cents?: number; held_cents?: number; unclear?: boolean; note?: string | null }
/** A gift card's part of the refund: it goes back onto the card, never into the wallet. */
export interface RefundGiftCard { id: number; share_cents: number; restored_cents: number; used_cents: number; amount: number; missing: boolean }
export interface RefundQuote { bookings: { id: number; code: string; total_cents: number; fee_cents: number; price_summary: CustomerPriceSummary; guest: RefundQuoteSide; host: RefundQuoteSide; gift_card?: RefundGiftCard | null }[] }
export interface RefundBookingBody {
  reason: string;
  /** Keyed by booking row id; a side left out is not written at all. gift_card puts money back onto the card. */
  entries: Record<string, { guest?: LedgerSide; host?: LedgerSide; gift_card?: { amount_cents: number } }>;
}

export interface RefundBookingResult {
  bookings: {
    id: number;
    code: string;
    guest: { row_id: number; type: 'c' | 'd'; amount_cents: number; balance_cents: number; description: string } | null;
    host: { row_id: number; type: 'c' | 'd'; amount_cents: number; description: string } | null;
    gift_card?: { id: number; amount_cents: number } | null;
  }[];
}

type Params = Record<string, string | number | string[]>;

/** One row of the guest booking list: a guest (masked surname) and how many bookings they hold. */
export interface BookingGuest {
  id: number;
  firstname: string;
  lastname: string;
  account_no: string;
  state: string;
  postcode: string;
  /** Sydney wall clock, as stored. */
  joined: string | null;
  total_bookings: number;
}

export const bookingsApi = {
  /** What cancelling for this side would do - nothing is written. */
  cancellation: (id: Id, side: CancelSide, signal?: AbortSignal) => http.get<CancelPreview>(`/bookings/${id}/cancellation`, { params: { side }, signal }),
  cancel: (id: Id, body: CancelBody) => http.post<CancelResult>(`/bookings/${id}/cancel`, body),
  /** The two ledgers for an ALREADY cancelled booking: each side its own amount and direction. */
  creditQuote: (id: Id, t: CreditTarget, signal?: AbortSignal) => http.get<DebitQuote>(`/bookings/${id}/credits/${t.side}/${t.row}/debit`, { signal }),
  debitCredit: (id: Id, t: CreditTarget, body: { amount_cents: number; expected_remaining_cents: number; expected_balance_cents: number; reason: string }) => http.post<{ amount_cents: number; balance_cents: number }>(`/bookings/${id}/credits/${t.side}/${t.row}/debit`, body),
  payment: (id: Id, signal?: AbortSignal) => http.get<BookingPayment>(`/bookings/${id}/payment`, {signal}),
  refundHistory: (id: Id, signal?: AbortSignal) => http.get<RefundHistoryPage>(`/bookings/${id}/refund-history`, { signal }),
  refundQuote: (id: Id, signal?: AbortSignal) => http.get<RefundQuote>(`/bookings/${id}/refund-booking`, { signal }),
  recordRefund: (id: Id, body: RefundBookingBody) => http.post<RefundBookingResult>(`/bookings/${id}/refund-booking`, body),
  /** What cancelling would change - nothing is written and no money is involved. */
  cancelBookingPreview: (id: Id, signal?: AbortSignal) => http.get<CancelOnlyPreview>(`/bookings/${id}/cancel-booking`, { signal }),
  cancelBookingOnly: (id: Id, body: { side: CancelSide; reason: string; settlement_mode: CancelSettlementMode; settlement_quote?: string }) => http.post<CancelOnlyResult>(`/bookings/${id}/cancel-booking`, body),
  /** What crediting the host would do - nothing is written, and the guest is never involved. */
  hostCredit: (id: Id, signal?: AbortSignal) => http.get<HostCreditPreview>(`/bookings/${id}/host-credit`, { signal }),
  creditHost: (id: Id, body: { amount_cents: number; description: string; last_row_id: number; note: string }) => http.post<HostCreditResult>(`/bookings/${id}/host-credit`, body),
  refundSent: (id: Id, body: { method: RefundMethod; amount_cents: number; reference: string; note: string }) => http.post<{ code: string; amount_cents: number }>(`/bookings/${id}/refund/sent`, body),
  refundClose: (id: Id, body: { reason: string }) => http.post<{ code: string; was_cents: number }>(`/bookings/${id}/refund/close`, body),
  list: (params: Params, signal?: AbortSignal) => http.get<BookingList>('/bookings', { params, signal }),
  calendarMonth: (params: Params, signal?: AbortSignal) => http.get<CalendarMonth>('/bookings/calendar/month', { params, signal }),
  /** Guests ranked by how many bookings they hold (the old admin's guest booking list). */
  guests: (params: Params, signal?: AbortSignal) => http.get<ListResult<BookingGuest>>('/bookings/guests', { params, signal }),
  messages: (id: Id, before: number | null, signal?: AbortSignal) => http.get<{ rows: ChatMessage[]; next_before_id: number | null }>(`/bookings/${id}/messages`, { params: before ? { before_id: before } : {}, signal }),
  historySections: (id: Id, details: boolean, signal?: AbortSignal) => http.get<Record<HistorySource, BookingHistoryPage>>(`/bookings/${id}/history`, { params: { scope: 'legacy', ...(details ? { details: 1 } : {}) }, signal }),
  history: (id: Id, scope: HistorySource, cursor: string | null, details: boolean, signal?: AbortSignal) => http.get<BookingHistoryPage>(`/bookings/${id}/history`, { params: { scope, ...(cursor ? { cursor } : {}), ...(details ? { details: 1 } : {}) }, signal }),
  calendarDay: (params: Params, signal?: AbortSignal) => http.get<CalendarDay>('/bookings/calendar/day', { params, signal }),
  one: (id: Id, signal?: AbortSignal) => http.get<BookingRecord>(`/bookings/${id}`, { params: { history: 'paged' }, signal }),
  /** Exactly the list's filters, search and order; paging is left out. */
  exportCsv: (params: Params) => {
    const { page: _page, per_page: _perPage, ...rest } = params;
    return http.download('/bookings/export.csv', { params: rest });
  },
};

/** One movement of money in a refund history entry. */
export interface RefundMove {
  account: 'guest' | 'host' | 'gift_card';
  direction: 'credit' | 'debit';
  amount_cents: number;
}
/** One money action an admin took on a booking (GET /bookings/:id/refund-history). */
export interface RefundHistoryEntry {
  id: number;
  action: string;
  label: string;
  /** The Sydney clock reading, shown as stored. */
  at: string | null;
  /** The admin; a masked copy until the access code, and empty when no name was kept. */
  by: string;
  reason: string;
  side?: 'guest' | 'host';
  moves: RefundMove[];
  sent?: { amount_cents: number; method_label: string; reference: string };
  closed_cents?: number;
}
export interface RefundHistoryPage {
  rows: RefundHistoryEntry[];
  truncated: boolean;
  identity_revealed: boolean;
  identity_pending: number;
}

export const bookingKeys = {
  all: ['bookings'] as const,
  list: (key: string) => ['bookings', 'list', key] as const,
  calendarMonth: (key: string) => ['bookings', 'calendar-month', key] as const,
  guests: (key: string) => ['bookings', 'guests', key] as const,
  calendarDay: (key: string) => ['bookings', 'calendar-day', key] as const,
  one: (id: Id) => ['bookings', 'one', id] as const,
  cancellation: (id: Id, side: CancelSide) => ['bookings', 'cancellation', id, side] as const,
  hostCredit: (id: Id) => ['bookings', 'host-credit', id] as const,
  cancelOnly: (id: Id) => ['bookings', 'cancel-booking', id] as const,
  refundHistory: (id: Id) => ['bookings', 'refund-history', id] as const,
};

export const REFUND_TONE: Record<RefundState, BadgeTone> = { to_send: 'warning', sent: 'success', none: 'neutral', unavailable: 'danger' };
/** How a refund can go back, and the line the guest's wallet history then shows (live's own wording). */
export const REFUND_METHODS: { value: RefundMethod; label: string; ledger: string | null; hint: string }[] = [
  { value: 'bank', label: 'Bank transfer', ledger: 'Sniffspace transferred the balance to your bank account', hint: 'Paid into the guest’s bank account.' },
  { value: 'card', label: 'Refund to the card', ledger: 'Refund to credit card', hint: 'Refunded to the card they paid with (Stripe dashboard).' },
  { value: 'paypal', label: 'PayPal', ledger: 'Sniffspace transferred the balance to your paypal account', hint: 'Sent to their PayPal account.' },
  { value: 'credit', label: 'Sniffspace credit', ledger: null, hint: 'No money leaves Sniffspace: the refund stays in the guest’s wallet to spend on a booking.' },
];

/** Dollars typed by a person -> cents; null when it is not a plain amount with at most 2 decimals. */
export const toCents = (text: string): number | null => {
  const v = String(text ?? '').trim().replace(/^\$/, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(v)) return null;
  const [whole, part = ''] = v.split('.');
  return Number(whole) * 100 + Number(part.padEnd(2, '0'));
};

/** Every status a booking can have: the server's status_label words, and the colour of the badge, the list row and the colour key (owner, 3 Dec 2026). */
export const BOOKING_STATUS: Record<BookingStatus, StatusDef> = {
  upcoming: { label: 'Upcoming', tone: 'info' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
  other: { label: 'Unknown status', tone: 'neutral' },
};
export const STATUS_TONE: Record<BookingStatus, BadgeTone> = {
  upcoming: BOOKING_STATUS.upcoming.tone,
  completed: BOOKING_STATUS.completed.tone,
  cancelled: BOOKING_STATUS.cancelled.tone,
  other: BOOKING_STATUS.other.tone,
};

/**
 * The Booking Log's statuses (the old site's words, as the server sends them), in the order a booking
 * meets them, each in the colour of the booking status it leads to: paid = upcoming (blue), completed
 * (green), cancelled (red); still paying is amber and a payment that stopped is grey (owner, 3 Dec 2026).
 */
export const BOOKING_LOG_STATUS: readonly StatusDef[] = [
  { label: 'Processing', tone: 'warning' },
  { label: 'Payment Done', tone: 'info' },
  { label: 'Booking Completed', tone: 'success' },
  { label: 'Booking Cancel', tone: 'danger' },
  { label: 'Payment Cancel', tone: 'neutral' },
];

/**
 * The colour of a Booking Log line; a line the log does not know (e.g. "Status changed") gets none, so
 * no colour ever claims a meaning the key does not give.
 *
 * @param {string} label - The line's status words.
 * @returns {StatusDef['tone'] | undefined} Its colour, if it is a known status.
 */
export const bookingLogTone = (label: string): StatusDef['tone'] | undefined => BOOKING_LOG_STATUS.find((s) => s.label === label)?.tone;

/** "09:00 am" -> "9:00 AM" (the app's booking times). */
export const visitTime = (label: string) =>
  String(label ?? '')
    .trim()
    .toUpperCase()
    .replace(/^0(?=\d)/, '')
    .replace(/(\d)(AM|PM)$/, '$1 $2');
