import { http } from '@/lib/http';
import type { Id, ListResult } from '@/types';

type Params = Record<string, string | number | string[]>;

/* ---------------- host payouts ---------------- */

export interface PayoutHost {
  id: number;
  name: string;
  email: string | null;
  mobile: string | null;
  account_no: string;
  spaces: string;
  bank: { on_file: boolean; changed_recently: boolean; changed_at: string | null };
}

export interface PayoutRow {
  id: Id;
  host: PayoutHost;
  credit_rows: number;
  debit_rows: number;
  credits_cents: number;
  debits_cents: number;
  /** To pay (credits less debits, never below $0) - or what was settled, on the paid tab. */
  amount_cents: number;
  /** What "Mark as paid" must quote (to-pay tab only). */
  fingerprint: string | null;
  /** When it was marked paid - Sydney wall clock. */
  paid_at: string | null;
  invoice: { exists: boolean; name: string; made_at: string | null };
  can_pay: boolean;
}

export interface PayoutMonth {
  month: number;
  year: number;
  label: string;
  future: boolean;
}

export interface PayoutList extends ListResult<PayoutRow> {
  summary: { hosts: number; amount_cents: number; without_bank: number; to_pay_hosts: number; paid_hosts: number };
  month: PayoutMonth;
  notice: string | null;
}

export interface PayoutLine {
  id: number;
  type: 'credit' | 'debit';
  description: string;
  amount_cents: number;
  liability_cents: number;
  booking: { code: string; id: number | null };
  booking_date: string | null;
  created_at: string | null;
  created_space_time?: string | null;
  paid: boolean;
  /** Sydney wall clock. */
  paid_at: string | null;
  paid_space_time?: string | null;
}

export interface PayoutDetail {
  month: PayoutMonth;
  host: PayoutHost;
  rows: PayoutLine[];
  to_pay: { credit_rows: number; debit_rows: number; credits_cents: number; debits_cents: number; to_pay_cents: number; fingerprint: string; can_pay: boolean };
  paid: { credit_rows: number; debit_rows: number; credits_cents: number; debits_cents: number; amount_cents: number };
  invoice: { exists: boolean; name: string; made_at: string | null; size: number };
  notice: string | null;
}

export interface BankAccount {
  id: number;
  is_default: boolean;
  state: 'ok' | 'missing' | 'unreadable';
  account_holder_name: string | null;
  bank_name: string | null;
  bsb_code: string | null;
  account_number: string | null;
  updated_at: string | null;
}

export interface PaidResult {
  host_id: number;
  month: number;
  year: number;
  amount_cents: number;
  rows: number;
  payout_row: number | null;
  invoice: { made: boolean; reason: string; name: string; url: string };
  email: { sent: boolean; blocked?: boolean; skipped?: boolean; reason?: string };
}

export interface ManyPaidResult {
  results: { host_id: number; status: string; message: string; amount_cents: number }[];
  paid: number;
  not_changed: number;
  amount_cents: number;
}

/* ---------------- host transactions ---------------- */

export interface LedgerRow {
  reversed?: boolean;
  id: Id;
  created_at: string | null;
  created_space_time?: string | null;
  booking_date: string | null;
  host: { id: number; name: string; email: string | null } | null;
  description: string;
  type: 'credit' | 'debit';
  amount_cents: number;
  liability_cents: number;
  balance_cents: number;
  paid: boolean;
  paid_at: string | null;
  paid_space_time?: string | null;
  booking: { code: string; id: number | null } | null;
  kind: 'booking' | 'payout';
}
export interface LedgerList extends ListResult<LedgerRow> {
  summary: { credits_cents: number; debits_cents: number };
  notice: string | null;
}

/* ---------------- SniffBank ---------------- */

export interface WalletPerson {
  id: number;
  name: string;
  email: string | null;
  mobile: string | null;
}
export interface WalletRow {
  id: Id;
  guest: WalletPerson | null;
  balance_cents: number;
  movements: number;
  last_at: string | null;
  last_space_time?: string | null;
}
export interface WalletList extends ListResult<WalletRow> {
  summary: { guests: number; positive: number; owed_cents: number; negative: number; zero: number };
  notice: string | null;
}
export interface Movement {
  id: Id;
  guest: WalletPerson | null;
  type: 'credit' | 'debit';
  description: string;
  amount_cents: number;
  balance_cents: number;
  booking: { key: number; id: number | null } | null;
  booking_date: string | null;
  created_at: string | null;
  created_space_time?: string | null;
  receipt: string | null;
}
export interface MovementList extends ListResult<Movement> {
  notice: string | null;
}
export interface GuestWallet {
  guest: WalletPerson;
  balance_cents: number;
  last_row_id: number;
  movements: number;
  rows: Movement[];
  total: number;
  page: number;
  per_page: number;
  cancelled_bookings: { id: number; code: string; date: string | null; space_name: string }[];
  notice: string | null;
}
export interface GatewayFee {
  found: boolean;
  provider: 'stripe' | 'paypal' | null;
  provider_name?: string;
  fee_cents?: number;
  gross_cents?: number;
  share_cents?: number;
  source?: string;
  reference?: string;
  reason?: string;
  booking: string;
}
export interface BankingMovement {
  id: number;
  person_id: number | null;
  type: 'credit' | 'debit';
  description: string;
  amount_cents: number;
  balance_after_cents: number;
  paid: boolean | null;
  occurred_at: string | null;
  occurred_space_time?: string | null;
  source: string;
}
export interface BankingTrace {
  booking: { id: number; code: string; guest_id: number | null; host_id: number | null; status: string; payment_method: string; stored_total_cents: number; discount_cents: number; service_fee_cents: number; stored_commission_cents: number; stored_wallet_paid_cents: number; stored_other_paid_cents: number; currency: string | null; source: string };
  wallet_rows: BankingMovement[];
  host_rows: BankingMovement[];
  provider: { status: 'not_checked' | 'fee_found' | 'unavailable'; provider?: string | null; reference?: string; source?: string; fee_cents?: number; gross_cents?: number; currency?: string | null; reason?: string; note?: string };
  bank: { status: 'unverified'; reason: string };
  journal: { status: 'unavailable'; reason?: string };
}
export type TransferMethod = 'bank' | 'paypal' | 'card';
export type FeeMode = 'provider' | 'manual' | 'none';

/** How money leaves a wallet, and the line the guest's history then shows (live's own words). */
export const TRANSFER_METHODS: { value: TransferMethod; label: string; ledger: string }[] = [
  { value: 'bank', label: 'Bank transfer', ledger: 'Sniffspace transferred the balance to your bank account' },
  { value: 'paypal', label: 'PayPal', ledger: 'Sniffspace transferred the balance to your paypal account' },
  { value: 'card', label: 'Refund to the card', ledger: 'Refund to credit card' },
];
export const FEE_LINE = 'Payment Gateway Fee';
export const CREDIT_LINE = 'Credit by Sniffspace';
export const creditForBooking = (code: string) => `Sniffspace Credit - booking cancellation for ID ${code}`;

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------------- calls ---------------- */

const stripPaging = (params: Params) => {
  const { page: _page, per_page: _perPage, sort: _sort, order: _order, ...rest } = params;
  return rest;
};

export const financeApi = {
  bankingTrace: (bookingId: Id, checkProvider: boolean, signal?: AbortSignal) => http.get<BankingTrace>(`/sniffbank/banking/bookings/${bookingId}`, { params: checkProvider ? { check_provider: 'true' } : {}, signal }),
  payouts: (params: Params, signal?: AbortSignal) => http.get<PayoutList>('/payouts', { params, signal }),
  payout: (hostId: Id, month: number, year: number, signal?: AbortSignal) => http.get<PayoutDetail>(`/payouts/${hostId}`, { params: { month, year }, signal }),
  bank: (hostId: Id) => http.get<{ rows: BankAccount[]; notice: string | null }>(`/payouts/${hostId}/bank`),
  markPaid: (hostId: Id, body: { month: number; year: number; fingerprint: string; transferred: true; reference: string; note: string }) => http.post<PaidResult>(`/payouts/${hostId}/paid`, body),
  markPaidMany: (body: { month: number; year: number; transferred: true; hosts: { id: number; fingerprint: string }[]; reference: string; note: string }) => http.post<ManyPaidResult>('/payouts/paid', body),
  remakeInvoice: (hostId: Id, month: number, year: number) => http.post<{ name: string; size: number; url: string }>(`/payouts/${hostId}/invoice`, { month, year }),
  invoice: (hostId: Id, month: number, year: number) => http.download(`/payouts/${hostId}/invoice`, { params: { month, year } }),
  exportPayouts: (params: Params) => http.download('/payouts/export.csv', { params: stripPaging(params) }),

  guestTransactions: (params: Params, signal?: AbortSignal) => http.get<MovementList>('/transactions/guests',{params,signal}),
  correct: (id: Id, body: {mode:'edit'|'reverse'; reason:string; amount_cents?:number; description?:string}) => http.post<{reversal:number;replacement:number|null}>(`/transactions/${id}/correction`, body),
  transactions: (params: Params, signal?: AbortSignal) => http.get<LedgerList>('/transactions', { params, signal }),
  exportTransactions: (params: Params) => {
    const { page: _page, per_page: _perPage, ...rest } = params;
    return http.download('/transactions/export.csv', { params: rest });
  },

  wallets: (params: Params, signal?: AbortSignal) => http.get<WalletList>('/sniffbank', { params, signal }),
  movements: (params: Params, signal?: AbortSignal) => http.get<MovementList>('/sniffbank/movements', { params, signal }),
  wallet: (userId: Id, params: Params, signal?: AbortSignal) => http.get<GuestWallet>(`/sniffbank/${userId}`, { params, signal }),
  fee: (userId: Id, bookingId: number, amountCents: number, signal?: AbortSignal) => http.get<GatewayFee>(`/sniffbank/${userId}/fee`, { params: { booking_id: bookingId, amount_cents: amountCents }, signal }),
  credit: (userId: Id, body: { kind: 'sniffspace' | 'booking'; booking_id?: number; amount_cents: number; note: string; last_row_id: number }) =>
    http.post<{ row_id: number; description: string; amount_cents: number; balance_cents: number }>(`/sniffbank/${userId}/credit`, body),
  transfer: (
    userId: Id,
    body: { method: TransferMethod; amount_cents: number; fee_mode: FeeMode; fee_cents?: number; booking_id?: number; reference: string; note: string; last_row_id: number },
  ) => http.post<{ rows: number[]; amount_cents: number; fee_cents: number; sent_cents: number; balance_cents: number }>(`/sniffbank/${userId}/transfer`, body),
  exportWallets: (params: Params) => http.download('/sniffbank/export.csv', { params: stripPaging(params) }),
};

export const financeKeys = {
  all: ['finance'] as const,
  payouts: (key: string) => ['finance', 'payouts', key] as const,
  payout: (hostId: Id, month: number, year: number) => ['finance', 'payout', hostId, month, year] as const,
  transactions: (key: string) => ['finance', 'transactions', key] as const,
  wallets: (key: string) => ['finance', 'wallets', key] as const,
  movements: (key: string) => ['finance', 'movements', key] as const,
  wallet: (userId: Id, key: string) => ['finance', 'wallet', userId, key] as const,
  fee: (userId: Id, bookingId: number, amount: number) => ['finance', 'fee', userId, bookingId, amount] as const,
};
