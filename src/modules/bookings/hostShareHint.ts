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
