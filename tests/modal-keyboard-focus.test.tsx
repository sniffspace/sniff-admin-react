import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { Modal } from '@/components/common/Modal';

it('the second click of the double click that opened the popup does nothing inside it', () => {
  /* A popup opens under the pointer, so the second click of a double click on its opener would
     land on whatever the popup put there: the backdrop (closing it) or its Save button. */
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const close = vi.fn();
  const save = vi.fn();
  render(<Modal open title="Review changes" onClose={close} footer={<button type="button" onClick={save}>Save changes</button>}>
    <p>One change to save.</p>
  </Modal>);
  const button = screen.getByRole('button', { name: 'Save changes' });
  const backdrop = screen.getByRole('button', { name: 'Close dialog', hidden: true });
  clock.mockReturnValue(1200);
  fireEvent.click(button, { detail: 2 });
  fireEvent.click(backdrop, { detail: 2 });
  expect(save).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  /* A single click is a real press, however soon after opening. */
  fireEvent.click(button, { detail: 1 });
  expect(save).toHaveBeenCalledTimes(1);
  /* Later on, a double click inside the popup is the person's own: its first click has acted, its second acts too. */
  clock.mockReturnValue(1000 + 601);
  fireEvent.click(button, { detail: 2 });
  expect(save).toHaveBeenCalledTimes(2);
  fireEvent.click(backdrop, { detail: 2 });
  expect(close).toHaveBeenCalledTimes(1);
  clock.mockRestore();
});

it('contains focus while saves disable every control and returns to the field and then the opener', async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  const form = (open: boolean, busy: boolean) => <>
    <button type="button">Open settings</button>
    <Modal open={open} busy={busy} title="Settings" onClose={close}
      footer={<button type="button" disabled={busy}>Save</button>}>
      <input aria-label="Site name" disabled={busy} />
    </Modal>
  </>;
  const { rerender } = render(form(false, false));
  const opener = screen.getByRole('button', { name: 'Open settings' });
  opener.focus();
  rerender(form(true, false));
  const field = screen.getByRole('textbox', { name: 'Site name' });
  expect(field).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
  rerender(form(true, true));
  const panel = screen.getByRole('dialog', { name: 'Settings' });
  expect(panel).toHaveFocus();
  expect(panel).toHaveAttribute('aria-busy', 'true');
  await user.tab();
  expect(panel).toHaveFocus();
  await user.tab({ shift: true });
  expect(panel).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(close).not.toHaveBeenCalled();
  rerender(form(true, false));
  expect(field).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(close).toHaveBeenCalledTimes(1);
  rerender(form(false, false));
  expect(opener).toHaveFocus();
});

it('skips disabled, hidden and excluded controls on entry and on both tab boundaries', async () => {
  const user = userEvent.setup();
  render(<Modal open title="Details" onClose={vi.fn()}>
    <input type="hidden" />
    <input disabled aria-label="Locked" />
    <div hidden><input aria-label="Hidden" /></div>
    <input aria-label="First usable field" />
    <button type="button">Last action</button>
    <button type="button" tabIndex={-1}>Auxiliary control</button>
    <input type="hidden" />
  </Modal>);
  const panel = within(screen.getByRole('dialog'));
  expect(panel.getByRole('textbox', { name: 'First usable field' })).toHaveFocus();
  const close = panel.getByRole('button', { name: 'Close' });
  const last = panel.getByRole('button', { name: 'Last action' });
  close.focus();
  await user.tab({ shift: true });
  expect(last).toHaveFocus();
  await user.tab();
  expect(close).toHaveFocus();
});

it('keeps keyboard events and body scroll with the innermost open dialog', async () => {
  const user = userEvent.setup();
  const outer = vi.fn();
  const inner = vi.fn();
  const form = (nested: boolean) => <Modal open title="Parent" onClose={outer}>
    <input aria-label="Parent field" />
    <Modal open={nested} title="Child" onClose={inner}><input aria-label="Child field" /></Modal>
  </Modal>;
  const { rerender } = render(form(false));
  const parentField = screen.getByRole('textbox', { name: 'Parent field' });
  rerender(form(true));
  expect(screen.getByRole('textbox', { name: 'Child field' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(inner).toHaveBeenCalledOnce();
  expect(outer).not.toHaveBeenCalled();
  rerender(form(false));
  expect(document.body.style.overflow).toBe('hidden');
  expect(parentField).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(outer).toHaveBeenCalledOnce();
});

it('leaves an active confirmation in charge of Escape and Tab', async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  render(<Modal open title="Edit" onClose={close}><input aria-label="Name" /></Modal>);
  render(<div role="alertdialog" aria-modal="true" aria-label="Confirm edit">
    <button type="button">Keep editing</button><button type="button">Confirm</button>
  </div>);
  screen.getByRole('button', { name: 'Keep editing' }).focus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(close).not.toHaveBeenCalled();
});
