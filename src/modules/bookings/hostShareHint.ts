import { formatMoney } from '@/lib/format';

/**
 * Explains the suggested credit: the host's share of the booking, less what the host already holds for it.
 *
 * @param amount - The server's proposal, the host's share and what the host already holds, in cents.
 * @returns The hint shown under the amount.
 */
export function hostShareHint(amount: { proposed_cents: number; share_cents?: number; held_cents?: number; held_unclear?: boolean }): string {
  if (amount.held_unclear) {
    return 'No credit is suggested: the host’s completion credit under this shared friend code cannot be matched to this visit. Check the host’s earnings before crediting.';
  }
  const share = amount.share_cents ?? amount.proposed_cents;
  const held = amount.held_cents ?? 0;
  const said = `Suggested credit: ${formatMoney(amount.proposed_cents)}. The host’s share of this booking is ${formatMoney(share)} (its total less the guest booking fee, the commission and any discount the host carries)`;
  return held > 0 ? `${said}, and the host already holds ${formatMoney(held)} for it.` : `${said}.`;
}

/**
 * Explains the host amount in the refund popup: where the suggested debit comes from, or why none is suggested.
 *
 * @param host - The host side of the quote: the proposal, the host's share and what the host holds, in cents.
 * @returns The hint, with the share the admin may use at a press when nothing is suggested; null when there is nothing to say.
 */
export function hostDebitHint(host: { amount: number; share_cents?: number; held_cents?: number; unclear?: boolean; recorded?: boolean }): { text: string; useShareCents: number | null } | null {
  if (host.recorded || host.unclear || host.share_cents == null) return null;
  const held = host.held_cents ?? 0;
  if (host.amount > 0) {
    return { text: `Suggested debit: ${formatMoney(host.amount)}. The host’s share of this booking is ${formatMoney(host.share_cents)} and the host holds ${formatMoney(held)} for it.`, useShareCents: null };
  }
  if (host.share_cents > 0 && held === 0) {
    return { text: `No debit is suggested: the host has not been credited for this booking, so there is nothing to take back. The host’s share is ${formatMoney(host.share_cents)}.`, useShareCents: host.share_cents };
  }
  return null;
}
