import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowActionsMenu } from '@/components/common/RowActionsMenu';

afterEach(cleanup);

/**
 * Opens the same typed confirmation used by Media with no server or delete operation.
 *
 * @param props - Observer for the confirmation action.
 * @returns A row trigger, a confirmation prompt and an unrelated button.
 */
function MediaActions({ confirm }: { confirm: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <RowActionsMenu rowId={19} items={[
      { key: 'view', label: 'Open' },
      { key: 'delete', label: 'Delete', tone: 'danger', onSelect: () => setOpen(true) },
    ]} />
    <button type="button">Next row</button>
    <ConfirmDialog open={open} title="Delete item?" message="Check the media item." confirmLabel="Delete item"
      tone="danger" typeToConfirm="DELETE" onConfirm={confirm} onCancel={() => setOpen(false)} />
  </>;
}

it.each(['Escape', 'Cancel'])('returns focus to the originating row after closing a confirmation with %s', async mode => {
  const user = userEvent.setup();
  const confirm = vi.fn();
  render(<MediaActions confirm={confirm} />);
  const trigger = screen.getByRole('button', { name: 'Actions for row 19' });
  trigger.focus();
  await user.keyboard('{Enter}{End}');
  expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  await user.keyboard('{Enter}');
  const dialog = within(screen.getByRole('alertdialog', { name: 'Delete item?' }));
  expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  if (mode === 'Escape') await user.keyboard('{Escape}');
  else await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(trigger).toHaveFocus();
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await user.tab();
  expect(screen.getByRole('button', { name: 'Next row' })).toHaveFocus();
  expect(confirm).not.toHaveBeenCalled();
});

it('closing a menu by clicking a different control does not steal its focus', async () => {
  const user = userEvent.setup();
  render(<MediaActions confirm={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Actions for row 19' }));
  const next = screen.getByRole('button', { name: 'Next row' });
  await user.click(next);
  expect(next).toHaveFocus();
  expect(screen.queryByRole('menu')).toBeNull();
});
