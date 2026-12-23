import { http } from '@/lib/http';
import type { Id, ListResult, StatusDef } from '@/types';

type Params = Record<string, string | number | string[]>;

/* ---------------- host payouts ---------------- */

export interface PayoutHost {
  id: number;
  name: string;
  email: string | null;
  mobile: string | null;
  account_no: string;
  spaces: string;
  bank: {
    on_file: boolean;
    changed_recently: boolean;
    changed_at: string | null;
    /** The account's masked copy, shown without the access code: never more than the last three digits. */
    masked?: { bank_name: string; bsb: string; account_ending: string } | null;
  };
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
  /** What a paid month still needs, worked out by the API (paid tab only; null while it is still to pay). */
  status: PaidStatusKey | null;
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

/* ---------------- SS Bank ---------------- */

interface BankSales {
  bookings: number;
  gross_cents: number;
  host_cents: number;
  commission_cents: number;
  processing_cents: number;
}

interface BankProvider extends BankSales {
  synced: number;
  fee_status?: 'empty' | 'setup' | 'complete' | 'partial' | 'pending' | 'skipped' | 'retry' | 'review';
  paid_cents: number | null;
  fee_cents: number | null;
  net_cents: number | null;
}

export interface BankPeriod extends BankSales {
  month: number;
  stripe: BankProvider;
  paypal: BankProvider;
  other: BankSales;
  gateway_bookings: number;
  synced: number;
  paid_cents: number | null;
  fee_cents: number | null;
  provider_net_cents: number | null;
  stripe_share: number | null;
  stripe_fees_cents: number | null;
  paypal_fees_cents: number | null;
  refunds: number;
  refunds_cents: number;
  admin_credits: number;
  admin_credits_cents: number;
  credits_cents: number;
  debits_cents: number;
  net_cents: number;
  balance_cents: number;
  standard_rates: boolean;
}

export interface BankLedger {
  year: number;
  months: BankPeriod[];
  ytd: BankPeriod;
  sync_available: boolean;
  sync_limit: number;
  sync_background?: boolean;
  sync_job?: BankJob | null;
}

export interface BankSyncResult {
  examined: number;
  synced: number;
  retry: number;
  review: number;
  skipped: number;
  stale: number;
  has_more: boolean;
}

export interface BankJob extends Omit<BankSyncResult, 'has_more'> {
  job_id: string | null;
  state: 'idle' | 'running' | 'external' | 'stopping' | 'paused' | 'complete' | 'failed';
  reason?: 'changed' | 'provider' | 'interrupted' | null;
}

export type FilteredPeriod = Omit<BankPeriod, 'net_cents' | 'balance_cents' | 'debits_cents' | 'refunds' | 'refunds_cents' | 'admin_credits' | 'admin_credits_cents'> & {
  completed: number;
};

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
export interface GuestWallet extends ListResult<Movement> {
  guest: WalletPerson;
  balance_cents: number;
  last_row_id: number;
  movements: number;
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
  ssBank: (signal?: AbortSignal) => http.get<BankLedger>('/transactions/ss-bank', { signal }),
  bankSyncStatus: (signal?: AbortSignal) => http.get<BankJob>('/transactions/ss-bank/sync/status', { signal }),
  startBankSync: () => http.post<BankJob>('/transactions/ss-bank/sync/start', {}),
  stopBankSync: (id: string) => http.post<BankJob>('/transactions/ss-bank/sync/stop', { job_id: id }),
  syncBank: () => http.post<BankSyncResult>('/transactions/ss-bank/sync', {}, { timeoutMs: 60_000 }),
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
  ssBank: ['finance', 'ss-bank'] as const,
  payouts: (key: string) => ['finance', 'payouts', key] as const,
  payout: (hostId: Id, month: number, year: number) => ['finance', 'payout', hostId, month, year] as const,
  transactions: (key: string) => ['finance', 'transactions', key] as const,
  wallets: (key: string) => ['finance', 'wallets', key] as const,
  movements: (key: string) => ['finance', 'movements', key] as const,
  wallet: (userId: Id, key: string) => ['finance', 'wallet', userId, key] as const,
  fee: (userId: Id, bookingId: number, amount: number) => ['finance', 'fee', userId, bookingId, amount] as const,
};

/** Every status a transaction can have: the word on its badge and the colour of the badge, the list row and the colour key (owner, 3 Dec 2026). */
export const LEDGER_STATUS = {
  paid: { label: 'Paid', tone: 'success' },
  unpaid: { label: 'Unpaid', tone: 'warning' },
  reversed: { label: 'Reversed', tone: 'neutral' },
} as const satisfies Record<string, StatusDef>;

/**
 * A transaction's status: paid, reversed, or still unpaid.
 *
 * @param {Pick<LedgerRow, 'paid' | 'reversed'>} r - The transaction.
 * @returns {StatusDef} The status's word and colour.
 */
export const ledgerStatus = (r: Pick<LedgerRow, 'paid' | 'reversed'>): StatusDef => (r.paid ? LEDGER_STATUS.paid : r.reversed ? LEDGER_STATUS.reversed : LEDGER_STATUS.unpaid);

/**
 * Whether a host on the "To pay" tab can be paid, by their bank account: the words on the Bank account
 * badge and the colour of the badge, the row and the colour key (owner, 3 Dec 2026). Amber asks for a
 * check before paying an account that changed recently; red cannot be paid at all.
 */
export const PAYOUT_BANK_STATUS = {
  ready: { label: 'On file', tone: 'success' },
  changed: { label: 'Bank details updated', tone: 'warning' },
  missing: { label: 'Missing', tone: 'danger' },
} as const satisfies Record<string, StatusDef>;

/** The colour key's words, which need "bank account" because the key stands away from the column. */
export const PAYOUT_BANK_LEGEND: readonly StatusDef[] = [
  { label: 'Bank account on file', tone: PAYOUT_BANK_STATUS.ready.tone },
  { label: 'Bank details updated', tone: PAYOUT_BANK_STATUS.changed.tone },
  { label: 'No bank account', tone: PAYOUT_BANK_STATUS.missing.tone },
];

/**
 * A host's bank account state for a payout.
 *
 * @param {Pick<PayoutRow, 'host'>} r - The payout row.
 * @returns {StatusDef} The state's word and colour.
 */
export const payoutBankStatus = (r: Pick<PayoutRow, 'host'>): StatusDef =>
  !r.host.bank.on_file ? PAYOUT_BANK_STATUS.missing : r.host.bank.changed_recently ? PAYOUT_BANK_STATUS.changed : PAYOUT_BANK_STATUS.ready;

/**
 * A paid month's state, worked out by the API (owner, 3 Dec 2026: row colours on Host completed payments):
 * the words on the Status badge and the colour of the badge, the row and the colour key. Red: rows added
 * after the payment are still to pay; amber: the host has no invoice file to download; green: paid ("Paid" is
 * green on every screen). A month closed at $0.00 (nothing was transferred) is "Paid" too: the amount column
 * says $0.00, and the word "Settled" is not used (owner, 23 Dec 2026).
 */
export const PAID_STATUS = {
  paid: { label: 'Paid', tone: 'success' },
  zero: { label: 'Paid', tone: 'success' },
  no_invoice: { label: 'Invoice not generated', tone: 'warning' },
  more_to_settle: { label: 'More to pay', tone: 'danger' },
} as const satisfies Record<string, StatusDef>;

export type PaidStatusKey = keyof typeof PAID_STATUS;

/* Owner, 4 Dec 2026: "Make the invoice again" is hidden as of now, on Host completed payments and on a host's
   month. Set this to true to bring it back; the server still allows it with the finance.invoice permission. */
export const SHOW_REMAKE_INVOICE = false;

/** The colour key for paid months, in the order the API sorts the Status column. */
export const PAID_LEGEND: readonly StatusDef[] = [PAID_STATUS.paid, PAID_STATUS.no_invoice, PAID_STATUS.more_to_settle];

/**
 * A paid month's state as the API named it. A name this screen does not know is shown as it came, in its own
 * colour, and never passed off as Paid.
 *
 * @param {Pick<PayoutRow, 'status'>} r - The payout row.
 * @returns {StatusDef} The state's word and colour.
 */
export const paidStatus = (r: Pick<PayoutRow, 'status'>): StatusDef =>
  r.status && Object.prototype.hasOwnProperty.call(PAID_STATUS, r.status) ? PAID_STATUS[r.status] : { label: r.status ? String(r.status) : 'Unknown', tone: 'violet' };
