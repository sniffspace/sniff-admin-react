import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DebitCreditDialog } from '@/modules/bookings/DebitCreditDialog';
import { RefundBookingDialog } from '@/modules/bookings/RefundBookingDialog';
import { bookingsApi } from '@/modules/bookings/api';
import type { RefundQuote } from '@/modules/bookings/api';
import { http } from '@/lib/http';
import { HomeFaqPopup } from '@/modules/app-pages/HomeFaqPopup';
import BankingExplorerPage from '@/modules/finance/BankingExplorerPage';
import { TransactionCorrection } from '@/modules/finance/TransactionCorrection';
import { financeApi } from '@/modules/finance/api';
import type { LedgerRow } from '@/modules/finance/api';

/* Owner, 23 Dec 2026: an empty required field showed the browser's own bubble ("Please fill out this field"), so
   neither the admin's message nor the server's answer was ever seen. Every form checks its own fields, the
   browser's check is switched off on each one, and a message stands under the field it is about. */

afterEach(() => vi.restoreAllMocks());

/**
 * Lists every screen source file under a folder.
 *
 * @param {string} folder - The folder to walk.
 * @returns {string[]} The files' paths.
 */
function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx$/.test(name) ? [path] : [];
  });
}

/**
 * Finds the opening tag of every form in a source file.
 *
 * @param {string} text - The file's text.
 * @returns {string[]} Each opening tag, on one line.
 */
function formTags(text: string): string[] {
  const tags: string[] = [];
  for (let at = text.indexOf('<form'); at !== -1; at = text.indexOf('<form', at + 1)) {
    if (/[\w-]/.test(text[at + 5] ?? '')) continue;
    let end = at + 5;
    /* The tag ends at the first ">" outside a {...} expression (an arrow inside onSubmit is not the end). */
    for (let depth = 0; end < text.length; end += 1) {
      const ch = text[end];
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      else if (ch === '>' && depth === 0) break;
    }
    tags.push(text.slice(at, end + 1).replace(/\s+/g, ' '));
  }
  return tags;
}

/**
 * Renders a popup inside the data client it needs.
 *
 * @param {ReactElement} popup - The popup to show.
 * @returns Queries scoped to the opened popup.
 */
async function open(popup: ReactElement) {
  render(<QueryClientProvider client={new QueryClient()}>{popup}</QueryClientProvider>);
  return within(await screen.findByRole('dialog'));
}

/**
 * Finds the message shown under one field.
 *
 * @param {HTMLElement} control - The field's input.
 * @returns {string} The text of the messages the input is described by.
 */
function messageUnder(control: HTMLElement): string {
  const ids = (control.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
}

it('every form switches off the browser’s own validation, so the admin’s own messages are the ones shown', () => {
  const missing: string[] = [];
  const src = join(process.cwd(), 'src');
  for (const path of files(src)) {
    for (const tag of formTags(readFileSync(path, 'utf8'))) {
      if (!/\bnoValidate\b/.test(tag)) missing.push(`${path.replace(src, '').replace(/\\/g, '/')}: ${tag.slice(0, 70)}`);
    }
  }
  expect(missing).toEqual([]);
});

describe('Homepage FAQ popup: each message stands under its own field', () => {
  it('an empty question and a blank answer are refused under their fields and nothing is sent', async () => {
    vi.spyOn(http, 'get').mockResolvedValue({ id: 5, group: 'home-guest', question: 'How do I book?', answer: 'Pick a time.', enabled: true, token: 't' } as never);
    const put = vi.spyOn(http, 'put');
    render(<QueryClientProvider client={new QueryClient()}><HomeFaqPopup initialId={5} close={vi.fn()} refresh={vi.fn()} /></QueryClientProvider>);
    const question = await screen.findByLabelText('Question');
    const answer = screen.getByLabelText('Answer');
    await userEvent.clear(question);
    await userEvent.clear(answer);
    await userEvent.type(answer, '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Save FAQ' }));
    expect(messageUnder(question)).toBe('Please enter the question.');
    expect(messageUnder(answer)).toBe('Please enter the answer.');
    expect(question).toHaveAttribute('aria-invalid', 'true');
    expect(put).not.toHaveBeenCalled();
    await userEvent.type(question, 'How do I cancel?');
    expect(question).not.toHaveAttribute('aria-invalid');
  });
});

describe('Banking explorer search: a message instead of a dead button', () => {
  it('explains an empty or impossible booking row ID under the field', async () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/finance/banking']}><Routes>
      <Route path="/finance/banking" element={<BankingExplorerPage />} /><Route path="/finance/banking/:bookingId" element={<p>Trace opened</p>} />
    </Routes></MemoryRouter></QueryClientProvider>);
    const field = screen.getByLabelText('Booking row ID');
    const button = screen.getByRole('button', { name: 'Trace booking' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(messageUnder(field)).toBe('Please enter a booking row ID.');
    expect(field).toHaveFocus();
    await userEvent.type(field, '0');
    expect(field).not.toHaveAttribute('aria-invalid');
    await userEvent.click(button);
    expect(messageUnder(field)).toBe('Enter a booking row ID from 1 to 2147483647.');
    await userEvent.clear(field);
    await userEvent.type(field, '99');
    await userEvent.click(button);
    expect(await screen.findByText('Trace opened')).toBeInTheDocument();
  });
});

describe('Refund popup: each message stands under its own field', () => {
  const quote = { bookings: [{ id: 100, code: '500100', total_cents: 2350, fee_cents: 100,
    price_summary: { rows: [], discount: null, subtotal_cents: null, total_cents: 2350, host_earnings_cents: 1800,
      platform_fees: { commission_cents: 450, commission_percent: 20, guest_fee_cents: 100, total_cents: 550 } },
    guest: { amount: 2250, posted_cents: 0, recorded: false, balance: 5812, description: 'Refund for Space Booking ID 500100' },
    host: { amount: 1800, posted_cents: 0, recorded: false, balance: 2940, description: 'Refund for booking ID 500100' } }] } as RefundQuote;

  /**
   * Opens the refund popup on the quote above.
   *
   * @returns Queries scoped to the popup.
   */
  async function refund() {
    vi.spyOn(bookingsApi, 'refundQuote').mockResolvedValue(quote);
    const modal = await open(<RefundBookingDialog open bookingId={100} code="500100" onClose={vi.fn()} onDebit={vi.fn()} />);
    await modal.findByRole('group', { name: 'Guest wallet' });
    return modal;
  }

  it('an empty reason is refused under the Reason field, not by the browser', async () => {
    const modal = await refund();
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    const reason = modal.getByLabelText(/Reason/);
    expect(reason).toHaveAttribute('aria-invalid', 'true');
    expect(messageUnder(reason)).toBe('Please enter a reason.');
    expect(reason).toHaveFocus();
    expect(modal.queryByRole('button', { name: 'Confirm refund' })).toBeNull();
  });

  it('an amount that is not money is refused under that amount', async () => {
    const modal = await refund();
    const guest = within(modal.getByRole('group', { name: 'Guest wallet' }));
    const amount = guest.getByLabelText('Amount ($)');
    await userEvent.clear(amount);
    await userEvent.type(amount, '12.345');
    await userEvent.type(modal.getByLabelText(/Reason/), 'Guest asked');
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(messageUnder(amount)).toBe('Enter a dollar amount with up to two decimal places.');
    expect(modal.getAllByRole('alert')).toHaveLength(1);
  });

  it('an empty ledger description is refused under that description', async () => {
    const modal = await refund();
    const host = within(modal.getByRole('group', { name: 'Host earnings' }));
    const description = host.getByLabelText('Ledger description');
    await userEvent.clear(description);
    await userEvent.type(modal.getByLabelText(/Reason/), 'Guest asked');
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    expect(description).toHaveAttribute('aria-invalid', 'true');
    expect(messageUnder(description)).toBe('Please enter a ledger description.');
  });

  it('a message goes away once its field is changed', async () => {
    const modal = await refund();
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    const reason = modal.getByLabelText(/Reason/);
    expect(messageUnder(reason)).toBe('Please enter a reason.');
    await userEvent.type(reason, 'G');
    expect(reason).not.toHaveAttribute('aria-invalid');
    expect(modal.queryByRole('alert')).toBeNull();
  });

  it('a reason with angle brackets is refused under the Reason field', async () => {
    const modal = await refund();
    const reason = modal.getByLabelText(/Reason/);
    await userEvent.type(reason, 'Guest <b>asked</b>');
    await userEvent.click(modal.getByRole('button', { name: 'Review refund' }));
    expect(messageUnder(reason)).toBe('Enter a reason without angle brackets.');
  });
});

describe('Debit popup: each message stands under its own field', () => {
  it('a debit over what is left and an empty description are both refused, each under its field', async () => {
    vi.spyOn(bookingsApi, 'creditQuote').mockResolvedValue({ credit_cents: 2000, debited_cents: 500, remaining_cents: 1500, balance_cents: 4000, max_cents: 1500, description: 'Booking id 500100 Completed' });
    const save = vi.spyOn(bookingsApi, 'debitCredit');
    const modal = await open(<DebitCreditDialog id={100} target={{ side: 'host', row: 7 }} close={vi.fn()} />);
    const amount = await modal.findByLabelText(/Debit amount/);
    await userEvent.clear(amount);
    await userEvent.type(amount, '15.01');
    await userEvent.click(modal.getByRole('button', { name: 'Confirm debit' }));
    expect(messageUnder(amount)).toBe('Enter a debit from $0.01 to $15.00.');
    expect(messageUnder(modal.getByLabelText(/Ledger description/))).toBe('Please enter a ledger description.');
    expect(save).not.toHaveBeenCalled();
  });
});

describe('Transaction correction: each message stands under its own field', () => {
  const row = { id: 9, amount_cents: 2500, description: 'Booking id 500100 Completed', type: 'credit' } as LedgerRow;

  it('an edit with no reason, no description and a wrong amount names all three under their fields', async () => {
    const save = vi.spyOn(financeApi, 'correct');
    const modal = await open(<TransactionCorrection row={row} mode="edit" close={vi.fn()} />);
    const amount = modal.getByLabelText(/Corrected amount/);
    const description = modal.getByLabelText(/Description/);
    await userEvent.clear(amount);
    await userEvent.type(amount, '0');
    await userEvent.clear(description);
    await userEvent.click(modal.getByRole('button', { name: 'Save correction' }));
    expect(messageUnder(amount)).toBe('Enter an amount of at least $0.01.');
    expect(amount).toHaveFocus();
    expect(messageUnder(description)).toBe('Please enter a description.');
    expect(messageUnder(modal.getByLabelText(/Reason/))).toBe('Please enter a reason.');
    expect(save).not.toHaveBeenCalled();
  });

  it('a reversal with no reason is refused under the Reason field', async () => {
    const save = vi.spyOn(financeApi, 'correct');
    const modal = await open(<TransactionCorrection row={row} mode="reverse" close={vi.fn()} />);
    await userEvent.click(modal.getByRole('button', { name: 'Confirm reversal' }));
    expect(messageUnder(modal.getByLabelText(/Reason/))).toBe('Please enter a reason.');
    expect(save).not.toHaveBeenCalled();
  });
});
