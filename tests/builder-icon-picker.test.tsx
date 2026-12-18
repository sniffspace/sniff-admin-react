import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { BlockField } from '../src/modules/builder/api';
import { BlockFields } from '../src/modules/builder/BlockFields';

const ICON: Record<string, BlockField> = {
  name: { label: 'the icon', kind: 'pattern', required: true },
  label: { label: 'the label', kind: 'text', max: 150 },
};

/**
 * Holds the icon block's values the way an editor does, and shows them back as JSON for the checks.
 *
 * @param props - What the block holds at first.
 * @returns The block's form.
 */
function Form({ start }: { start: Record<string, unknown> }) {
  const [values, setValues] = useState(start);
  return <><BlockFields fields={ICON} values={values} change={setValues} /><output aria-label="Saved">{JSON.stringify(values)}</output></>;
}
const saved = () => JSON.parse(screen.getByLabelText('Saved').textContent!);

it('chooses an icon from the ones the site can draw, by searching its name', async () => {
  const user = userEvent.setup();
  render(<Form start={{ name: 'star' }} />);
  const opener = screen.getByRole('button', { name: 'Choose icon' });
  expect(screen.getByRole('group', { name: 'Icon' })).toHaveTextContent('star');
  await user.click(opener);
  const window = screen.getByRole('dialog', { name: 'Choose an icon' });
  expect(await within(window).findByRole('button', { name: 'star' })).toHaveAttribute('aria-pressed', 'true');
  await user.type(within(window).getByRole('searchbox', { name: 'Search icons' }), 'hear');
  expect(within(window).getAllByRole('button', { pressed: false }).map(button => button.getAttribute('aria-label'))).toEqual(['heart']);
  await user.click(within(window).getByRole('button', { name: 'heart' }));
  expect(saved()).toEqual({ name: 'heart' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener).toHaveFocus();
});

it('offers the brand icons the site draws although the admin has no picture of them', async () => {
  const user = userEvent.setup();
  render(<Form start={{}} />);
  await user.click(screen.getByRole('button', { name: 'Choose icon' }));
  const window = screen.getByRole('dialog', { name: 'Choose an icon' });
  await user.type(within(window).getByRole('searchbox', { name: 'Search icons' }), 'git');
  expect(within(window).getAllByRole('button', { pressed: false }).map(button => button.getAttribute('aria-label')))
    .toEqual(['git-branch', 'git-commit', 'git-merge', 'git-pull-request', 'github', 'gitlab']);
  await user.clear(within(window).getByRole('searchbox', { name: 'Search icons' }));
  await user.type(within(window).getByRole('searchbox', { name: 'Search icons' }), 'zzz');
  expect(within(window).getByText('No icon has that name.')).toBeVisible();
});

it('says when the saved icon is one the site cannot draw, so the block would show nothing', async () => {
  render(<Form start={{ name: 'unicorn' }} />);
  expect(await screen.findByText('The site cannot show this icon. Choose another.')).toBeVisible();
});
