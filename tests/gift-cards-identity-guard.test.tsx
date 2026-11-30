import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/* Owner, 26 Nov 2026: the list stays masked even after the code, as in myAdmin, so the bar that offers the code is
   on a gift card's own pages only. */
it('shows the shared real-details access bar on a gift card’s own pages, and not on the list', () => {
  const root = join(process.cwd(), 'src/modules/gift-cards');
  for (const page of ['GiftCardDetailPage.tsx', 'GiftCardFormPage.tsx']) {
    const source = readFileSync(join(root, page), 'utf8');
    expect(source, page).toContain('<IdentityAccessBar />');
  }
  expect(readFileSync(join(root, 'GiftCardsPage.tsx'), 'utf8')).not.toContain('<IdentityAccessBar');
});

it('does not fill the edit form with masked person fields', () => {
  const source = readFileSync(join(process.cwd(), 'src/modules/gift-cards/GiftCardFormPage.tsx'), 'utf8');
  expect(source).toContain("record.data.identity !== 'revealed'");
});

it('uses the admin form layout, sender mobile and date pickers for delivery and expiry', () => {
  const source = readFileSync(join(process.cwd(), 'src/modules/gift-cards/GiftCardFormPage.tsx'), 'utf8');
  expect(source).toContain('Recipient details');
  expect(source).toContain('Sender details');
  expect(source).toContain('from_number');
  expect(source).toContain('<GiftCardDateField');
  expect(source).toContain("label=\"Expiry date\"");
});

it('shows a linkable signed gift card history and reconciliation warning', () => {
  const source = readFileSync(join(process.cwd(), 'src/modules/gift-cards/GiftCardDetailPage.tsx'), 'utf8');
  expect(source).toContain('history_mismatch_cents');
  expect(source).toContain('change_cents');
  expect(source).toContain('booking_id');
  expect(source).toContain('history_total');
});
