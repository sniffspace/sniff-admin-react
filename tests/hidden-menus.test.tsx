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
  it('the sidebar shows every group except System, even with every permission', () => {
    const groups = buildNav(everything).map((s) => s.group);
    expect(new Set(groups)).toEqual(new Set(['Overview', 'People', 'Listings', 'Bookings', 'Finance', 'Reports', 'Communication', 'Marketing']));
    /* Owner, 30 Nov 2026: Coupons, Gift cards and Space alerts are back in the menu. */
    expect(buildNav(everything).find((s) => s.group === 'Marketing')?.items.map((i) => i.key)).toEqual(['discounts', 'giftCards', 'alerts', 'media']);
  });

  it('Communication shows Chat only: the sending screen is kept out of the menu (owner, 28 Nov)', () => {
    const comms = buildNav(everything).find((s) => s.group === 'Communication');
    expect(comms?.items.map((i) => i.key)).toEqual(['chat']);
    expect(moduleForPath('/communication/messages'), 'its page stays registered').toBeDefined();
  });

  it('Finance shows Transactions only: Host payouts is kept out of the menu (owner, 27 Nov)', () => {
    const finance = buildNav(everything).find((s) => s.group === 'Finance');
    expect(finance?.items.map((i) => i.key)).toEqual(['transactions']);
    expect(moduleForPath('/finance/payouts'), 'its page stays registered').toBeDefined();
  });

  it('their pages stay registered: breadcrumbs and links from other screens keep working', () => {
    for (const path of ['/system/logs', '/admins', '/roles', '/marketing/coupons', '/marketing/gift-cards', '/communication/chat', '/finance/transactions', '/finance/payouts']) {
      expect(moduleForPath(path), path).toBeDefined();
    }
    expect([...HIDDEN_GROUPS].sort()).toEqual(['System']);
  });

  it('the Refunds screen is gone: no module and no page at /finance/refunds', () => {
    expect(MODULES.filter((m) => m.group === 'Finance').map((m) => m.key)).toEqual(['transactions', 'payouts']);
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
