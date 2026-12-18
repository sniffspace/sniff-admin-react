import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

const previousOverflow = document.body.style.overflow;

afterEach(() => {
  cleanup();
  document.body.style.overflow = previousOverflow;
});

it('Tab reaches the confirmation input and skips the locked action until its word matches', async () => {
  const user = userEvent.setup();
  const confirm = vi.fn();
  render(<><button>Background</button><ConfirmDialog open title="Remove item?" message="Check the item."
    typeToConfirm="DELETE" onConfirm={confirm} onCancel={vi.fn()} /></>);
  const dialog = within(screen.getByRole('alertdialog', { name: 'Remove item?' }));
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const action = dialog.getByRole('button', { name: 'Confirm' });
  const input = dialog.getByRole('textbox', { name: 'Type DELETE to continue' });
  expect(cancel).toHaveFocus();
  expect(action).toBeDisabled();
  await user.tab();
  expect(input).toHaveFocus();
  await user.tab({ shift: true });
  expect(cancel).toHaveFocus();
  await user.tab({ shift: true });
  expect(input).toHaveFocus();
  await user.keyboard('DELETE');
  expect(action).toBeEnabled();
  await user.tab();
  expect(cancel).toHaveFocus();
  await user.tab();
  expect(action).toHaveFocus();
  await user.tab();
  expect(input).toHaveFocus();
  expect(confirm).not.toHaveBeenCalled();
});

it('a parent update preserves partial input and focus while Escape invokes only the latest cancel handler', async () => {
  const user = userEvent.setup();
  const first = vi.fn();
  const latest = vi.fn();
  const shared = { open: true, title: 'Confirm item', message: 'Check the item.', typeToConfirm: 'DELETE', onConfirm: vi.fn() };
  const view = render(<ConfirmDialog {...shared} onCancel={first} />);
  const input = screen.getByRole('textbox');
  await user.type(input, 'DEL');
  view.rerender(<ConfirmDialog {...shared} onCancel={latest} />);
  expect(input).toHaveValue('DEL');
  expect(input).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(first).not.toHaveBeenCalled();
  expect(latest).toHaveBeenCalledTimes(1);
});

it('a different record in an open prompt requires a fresh confirmation word', async () => {
  const user = userEvent.setup();
  const props = { open: true, title: 'Confirm item', typeToConfirm: 'DELETE', onConfirm: vi.fn(), onCancel: vi.fn() };
  const view = render(<ConfirmDialog {...props} message="Check item one." />);
  await user.type(screen.getByRole('textbox'), 'DELETE');
  const confirm = screen.getByRole('button', { name: 'Confirm' });
  expect(confirm).toBeEnabled();
  view.rerender(<ConfirmDialog {...props} message="Check item two." />);
  expect(confirm).toBeDisabled();
  expect(screen.getByRole('textbox')).toHaveValue('');
});

it('a busy confirmation keeps keyboard focus inside, ignores Escape and restores the parent scroll lock on close', async () => {
  const user = userEvent.setup();
  const cancel = vi.fn();
  const props = { title: 'Confirm change', message: 'Check the details.', onConfirm: vi.fn(), onCancel: cancel };
  document.body.style.overflow = 'hidden';
  const view = render(<><button>Trigger</button><ConfirmDialog {...props} open={false} /></>);
  const trigger = screen.getByRole('button', { name: 'Trigger' });
  trigger.focus();
  view.rerender(<><button>Trigger</button><ConfirmDialog {...props} open /></>);
  view.rerender(<><button>Trigger</button><ConfirmDialog {...props} open busy /></>);
  const panel = screen.getByRole('alertdialog');
  expect(panel).toHaveFocus();
  await user.tab();
  await user.tab({ shift: true });
  await user.keyboard('{Escape}');
  expect(panel).toHaveFocus();
  expect(cancel).not.toHaveBeenCalled();
  view.rerender(<><button>Trigger</button><ConfirmDialog {...props} open={false} /></>);
  expect(trigger).toHaveFocus();
  expect(document.body.style.overflow).toBe('hidden');
});

it('reverse Tab in a message link returns to the final action, without reaching the background', async () => {
  const user = userEvent.setup();
  render(<><button>Behind</button><ConfirmDialog open title="Continue?" message={<a href="#details">Details</a>}
    onConfirm={vi.fn()} onCancel={vi.fn()} /></>);
  const link = screen.getByRole('link', { name: 'Details' });
  await user.tab({ shift: true });
  expect(link).toHaveFocus();
  await user.tab({ shift: true });
  expect(screen.getByRole('button', { name: 'Confirm' })).toHaveFocus();
});
