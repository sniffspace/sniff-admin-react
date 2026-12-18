import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import type { BlockField } from '../src/modules/builder/api';
import { BlockFields } from '../src/modules/builder/BlockFields';

const LIST: Record<string, BlockField> = { items: { label: 'the items', kind: 'strings', max: 300, maxCount: 4 } };
const TABS: Record<string, BlockField> = {
  tabs: { label: 'tabs', kind: 'items', max: 3, fields: { label: { label: 'label', kind: 'text', required: true, max: 80 } } },
};

/** Holds the values the way an editor does, and shows them back as JSON for the checks. */
function Form({ fields, start }: { fields: Record<string, BlockField>; start: Record<string, unknown> }) {
  const [values, setValues] = useState(start);
  return <><BlockFields fields={fields} values={values} change={setValues} /><output>{JSON.stringify(values)}</output></>;
}
const stored = () => JSON.parse(screen.getByRole('status').textContent ?? '{}');

it('moves a list item up and down, and the ends cannot move past the list', async () => {
  const user = userEvent.setup();
  render(<Form fields={LIST} start={{ items: ['Water', 'Shade', 'Fence'] }} />);
  expect(screen.getByRole('button', { name: 'Move item 1 of Items up' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Move item 3 of Items down' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Move item 3 of Items up' }));
  expect(stored().items).toEqual(['Water', 'Fence', 'Shade']);
  await user.click(screen.getByRole('button', { name: 'Move item 1 of Items down' }));
  expect(stored().items).toEqual(['Fence', 'Water', 'Shade']);
});

it('copies an item right after itself, until the list is full', async () => {
  const user = userEvent.setup();
  render(<Form fields={LIST} start={{ items: ['Water', 'Shade', 'Fence'] }} />);
  await user.click(screen.getByRole('button', { name: 'Duplicate item 1 of Items' }));
  expect(stored().items).toEqual(['Water', 'Water', 'Shade', 'Fence']);
  expect(screen.getByRole('button', { name: 'Duplicate item 1 of Items' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Add item' })).toBeDisabled();
});

it('copies a group of fields without tying the copy to the original', async () => {
  const user = userEvent.setup();
  render(<Form fields={TABS} start={{ tabs: [{ label: 'Hours' }, { label: 'Rules' }] }} />);
  await user.click(screen.getByRole('button', { name: 'Duplicate item 1 of Tabs' }));
  const second = screen.getByRole('group', { name: 'Tab 2' });
  await user.type(within(second).getByLabelText('Label'), ' copy');
  expect(stored().tabs).toEqual([{ label: 'Hours' }, { label: 'Hours copy' }, { label: 'Rules' }]);
});

it('removes an item and keeps the others in order', async () => {
  const user = userEvent.setup();
  render(<Form fields={LIST} start={{ items: ['Water', 'Shade', 'Fence'] }} />);
  await user.click(screen.getByRole('button', { name: 'Remove item 2 of Items' }));
  expect(stored().items).toEqual(['Water', 'Fence']);
});

it('marks what must be filled in, without changing the name a screen reader hears', () => {
  render(<Form fields={{ text: { label: 'the text', kind: 'text', required: true, max: 300 }, name: { label: 'name', kind: 'text', max: 150 } }} start={{}} />);
  expect(screen.getByLabelText('Text')).toBeRequired();
  expect(screen.getByLabelText('Name')).not.toBeRequired();
});

it('folds entries of several fields under their own words, and opens one at a time', async () => {
  const user = userEvent.setup();
  const gallery: Record<string, BlockField> = { items: { label: 'the pictures', kind: 'items', max: 100, fields: {
    title: { label: 'the title', kind: 'text', max: 80 }, alt: { label: 'a description of the picture', kind: 'text', max: 300 },
  } } };
  render(<Form fields={gallery} start={{ items: [{ title: 'Beach' }, { alt: 'A dog in the park' }, {}] }} />);
  const beach = screen.getByRole('button', { name: 'Beach' });
  expect(beach).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByLabelText('Title')).toBeNull();
  await user.click(beach);
  expect(screen.getByLabelText('Title')).toHaveValue('Beach');
  await user.click(screen.getByRole('button', { name: 'A dog in the park' }));
  expect(screen.getAllByLabelText('Title')).toHaveLength(1);
  expect(screen.getByLabelText('Title')).toHaveValue('');
  // An entry with no words of its own is called by its place.
  expect(screen.getByRole('button', { name: 'Picture 3' })).toHaveAttribute('aria-expanded', 'false');
  await user.click(screen.getByRole('button', { name: 'Add picture' }));
  expect(screen.getByRole('button', { name: 'Picture 4' })).toHaveAttribute('aria-expanded', 'true');
});

it('offers a copy of a folded entry only once it is open, so its own words have room', async () => {
  const user = userEvent.setup();
  const gallery: Record<string, BlockField> = { items: { label: 'the pictures', kind: 'items', max: 9, fields: {
    title: { label: 'the title', kind: 'text', max: 80 }, alt: { label: 'a description', kind: 'text', max: 300 },
  } } };
  render(<Form fields={gallery} start={{ items: [{ title: 'Beach' }, { title: 'Park' }] }} />);
  expect(screen.queryByRole('button', { name: /^Duplicate/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Park' }));
  await user.click(screen.getByRole('button', { name: 'Duplicate item 2 of Pictures' }));
  expect(stored().items).toEqual([{ title: 'Beach' }, { title: 'Park' }, { title: 'Park' }]);
});

it('shows a plain mark in place of an entry picture that cannot be loaded', () => {
  const gallery: Record<string, BlockField> = { items: { label: 'the pictures', kind: 'items', max: 9, fields: {
    src: { label: 'the picture', kind: 'picture' }, alt: { label: 'a description', kind: 'text', max: 300 },
  } } };
  const { container } = render(<QueryClientProvider client={new QueryClient()}><Form fields={gallery} start={{ items: [{ src: 'https://pics.example.test/gone.webp', alt: 'Gate' }] }} /></QueryClientProvider>);
  const small = container.querySelector('button img')!;
  fireEvent.error(small);
  expect(container.querySelector('button img')).toBeNull();
  expect(screen.getByRole('button', { name: 'Gate' })).toBeVisible();
});
