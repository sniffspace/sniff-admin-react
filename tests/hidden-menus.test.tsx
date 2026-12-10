// Owner, 5 Dec 2026: the Activity logs menu is back ("logs menu missing hai"), so System is shown
// with that one item while its other modules stay out of the menu.
// Owner, 26 Nov 2026: the System, Marketing, Communication and Finance menus are hidden for now
// ("abhi zaroorat nhi", "Finance menu bhi hide kardo"), and the Refunds screen is gone ("nikal
// do"; refunds are done by hand on live). The hidden groups' pages stay registered, so a link
// from another screen and the breadcrumbs still work, and a menu comes back by taking its group
// off HIDDEN_GROUPS.
import { describe, expect, it } from 'vitest';
import { buildNav } from '@/data/nav';
import { HIDDEN_GROUPS, MODULES, moduleForPath } from '@/data/modules';
import { MODULE_ROUTES } from '@/modules';

const everything = () => true;

describe('hidden menus', () => {
  it('the sidebar shows every group, even with every permission', () => {
    const groups = buildNav(everything).map((s) => s.group);
    expect(new Set(groups)).toEqual(new Set(['Overview', 'People', 'Listings', 'Bookings', 'Finance', 'Reports', 'Communication', 'Marketing', 'System']));
    /* Owner, 30 Nov 2026: Coupons, Gift cards and Space alerts are back in the menu. Owner, 8 Dec 2026:
       the Page manager joins them as "Pages", the words and pictures of the app's 21 pages. */
    expect(buildNav(everything).find((s) => s.group === 'Marketing')?.items.map((i) => i.key)).toEqual(['discounts', 'giftCards', 'alerts', 'media', 'pages']);
  });

  it('System shows Activity logs only: the rest stays out of the menu (owner, 26 Nov and 5 Dec)', () => {
    const system = buildNav(everything).find((s) => s.group === 'System');
    expect(system?.items.map((i) => i.key)).toEqual(['logs']);
    expect(system?.items.map((i) => i.label)).toEqual(['Activity logs']);
    for (const path of ['/admins', '/roles', '/system/settings', '/system/lookups']) {
      expect(moduleForPath(path), path + ' stays registered').toBeDefined();
    }
  });

  it('Communication shows Chat only: the sending screen is kept out of the menu (owner, 28 Nov)', () => {
    const comms = buildNav(everything).find((s) => s.group === 'Communication');
    expect(comms?.items.map((i) => i.key)).toEqual(['chat']);
    expect(moduleForPath('/communication/messages'), 'its page stays registered').toBeDefined();
  });

  it('Finance shows Transactions and Host completed payments; paying hosts (Host payouts) stays out of the menu (owner, 27 Nov and 3 Dec)', () => {
    const finance = buildNav(everything).find((s) => s.group === 'Finance');
    expect(finance?.items.map((i) => i.key)).toEqual(['transactions', 'payoutsCompleted']);
    expect(finance?.items.map((i) => i.label)).toEqual(['Transactions', 'Host completed payments']);
    expect(moduleForPath('/finance/payouts'), 'its page stays registered').toBeDefined();
    expect(moduleForPath('/finance/payouts/completed')?.key).toBe('payoutsCompleted');
    expect(moduleForPath('/finance/payouts/completed/501')?.key, 'a host month opened from the paid list belongs to it').toBe('payoutsCompleted');
    expect(moduleForPath('/finance/payouts/501')?.key).toBe('payouts');
  });

  it('their pages stay registered: breadcrumbs and links from other screens keep working', () => {
    for (const path of ['/system/logs', '/admins', '/roles', '/marketing/coupons', '/marketing/gift-cards', '/communication/chat', '/finance/transactions', '/finance/payouts', '/finance/payouts/completed']) {
      expect(moduleForPath(path), path).toBeDefined();
    }
    expect([...HIDDEN_GROUPS], 'no group is hidden wholesale any more; a module stays out of the menu with hideInNav').toEqual([]);
  });

  it('the Refunds screen is gone: no module and no page at /finance/refunds', () => {
    expect(MODULES.filter((m) => m.group === 'Finance').map((m) => m.key)).toEqual(['transactions', 'payouts', 'payoutsCompleted']);
    expect(MODULES.some((m) => m.path === '/finance/refunds')).toBe(false);
    expect(MODULE_ROUTES.some((r) => r.path === 'finance/refunds'), 'no page behind the old address either').toBe(false);
  });

  it('the SniffBank screens are switched off for now (owner, 26 Nov): no module and no page for wallets or the banking explorer', () => {
    for (const path of ['/finance/ledger', '/finance/banking']) expect(MODULES.some((m) => m.path === path), path).toBe(false);
    for (const path of ['finance/ledger', 'finance/ledger/:userId', 'finance/banking', 'finance/banking/:bookingId']) {
      expect(MODULE_ROUTES.some((r) => r.path === path), path).toBe(false);
    }
  });
});
