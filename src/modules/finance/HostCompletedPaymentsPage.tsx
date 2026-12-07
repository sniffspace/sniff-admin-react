import { HostPayoutsView } from './HostPayoutsPage';

/**
 * Finance -> Host completed payments: the old admin's "Host Completed Payment" menu item (owner, 3 Dec 2026:
 * switch it on as well, and make all of it work properly). The months already marked as paid and what each
 * still needs; paying a host stays on Host payouts, which is not in the menu.
 *
 * @returns {JSX.Element} The paid months of the chosen month.
 */
export default function HostCompletedPaymentsPage() {
  return <HostPayoutsView completed />;
}
