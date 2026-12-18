import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { InspectorTabs } from '../src/modules/builder/InspectorTabs';
import { makeLayer } from '../src/modules/app-pages/nativeDesign';
import { layerFields } from '../src/modules/builder/layerFields';
import type { Layer } from '../src/modules/builder/layers';

/**
 * Opens the same controlled content inspector as the page and site editors.
 *
 * @param props - The kind of disclosure block.
 * @returns The inspector and a read-only copy of the submitted document.
 */
function Fields({ type }: { type: string }) {
  const [value, setValue] = useState(() => makeLayer(type, true));
  return <QueryClientProvider client={new QueryClient()}>
    <InspectorTabs layer={value} change={setValue}>More controls</InspectorTabs>
    <output data-testid="saved">{JSON.stringify(value)}</output>
  </QueryClientProvider>;
}

/**
 * Opens one tab or question of the block, the way a person does.
 *
 * @param kind - "Question" or "Tab".
 * @param position - Its place in the list, from 1.
 * @returns The controls of that one item.
 */
function item(kind: string, position: number) {
  const entry = within(screen.getByRole('group', { name: kind + ' ' + position }));
  const heading = entry.getAllByRole('button')[0]!;
  if (heading.getAttribute('aria-expanded') === 'false') fireEvent.click(heading);
  return entry;
}

it.each(['accordion', 'tabs'])('edits the label and matching body in one step for %s', type => {
  render(<Fields type={type} />);
  const accordion = type === 'accordion';
  const kind = accordion ? 'Question' : 'Tab';
  const title = accordion ? 'Question' : 'Name';
  const content = accordion ? 'Answer' : 'Content';
  const current = () => JSON.parse(screen.getByTestId('saved').textContent!) as Layer;
  // A block's only item is open from the start.
  fireEvent.change(within(screen.getByRole('group', { name: kind + ' 1' })).getByLabelText(title), { target: { value: 'When?' } });
  fireEvent.change(item(kind, 1).getByLabelText(content), { target: { value: 'In June' } });
  fireEvent.click(screen.getByRole('button', { name: accordion ? 'Add question' : 'Add tab' }));
  const node = current();
  expect(node.props?.labels).toEqual(['When?', accordion ? 'Question 2' : 'Tab 2']);
  expect(node.blocks?.[0]?.props?.text).toBe('In June');
  expect(node.blocks?.[1]?.id).not.toBe(node.blocks?.[0]?.id);
  // The new item opens, and the one before it folds away under its own words.
  expect(within(screen.getByRole('group', { name: kind + ' 2' })).getByLabelText(title)).toHaveAttribute('maxlength', accordion ? '300' : '80');
  expect(within(screen.getByRole('group', { name: kind + ' 2' })).getByLabelText(content)).toHaveAttribute('maxlength', '5000');
  expect(screen.getByRole('button', { name: 'When?' })).toHaveAttribute('aria-expanded', 'false');
  expect(layerFields(node, { [type]: { label: type, fields: { labels: { label: 'Names', kind: 'strings' } }, holds: true, versions: [1] } })).not.toHaveProperty('labels');
});

it.each(['accordion', 'tabs'])('moves, copies and removes one item of %s together with its content', type => {
  render(<Fields type={type} />);
  const accordion = type === 'accordion';
  const kind = accordion ? 'Question' : 'Tab';
  const name = kind.toLowerCase();
  const title = accordion ? 'Question' : 'Name';
  const content = accordion ? 'Answer' : 'Content';
  const current = () => JSON.parse(screen.getByTestId('saved').textContent!) as Layer;
  const words = () => [current().props?.labels, current().blocks?.map(block => block.props?.text)];
  fireEvent.click(screen.getByRole('button', { name: 'Add ' + name }));
  for (const [position, label, text] of [[1, 'First', 'One'], [2, 'Second', 'Two']] as const) {
    fireEvent.change(item(kind, position).getByLabelText(title), { target: { value: label } });
    fireEvent.change(item(kind, position).getByLabelText(content), { target: { value: text } });
  }
  expect(screen.getByRole('button', { name: 'Move ' + name + ' 1 up' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Move ' + name + ' 2 up' }));
  expect(words()).toEqual([['Second', 'First'], ['Two', 'One']]);
  // The open item stays open in its new place.
  expect(within(screen.getByRole('group', { name: kind + ' 1' })).getByLabelText(title)).toHaveValue('Second');

  fireEvent.click(screen.getByRole('button', { name: 'Duplicate ' + name + ' 1' }));
  expect(words()).toEqual([['Second', 'Second', 'First'], ['Two', 'Two', 'One']]);
  const ids = current().blocks?.map(block => block.id) ?? [];
  expect(new Set(ids).size).toBe(ids.length);

  fireEvent.click(screen.getByRole('button', { name: 'Remove ' + name + ' 2' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }));
  expect(words()).toEqual([['Second', 'First'], ['Two', 'One']]);
});

it.each(['accordion', 'tabs'])('adds a block to one item of %s, and opens what is already in it', type => {
  const insert = vi.fn();
  const open = vi.fn();
  const heading: Layer = { id: 'title', type: 'heading', v: 1, props: { text: 'Gate code' } };
  const picture: Layer = { id: 'map', type: 'picture', v: 1, props: {} };
  const layer: Layer = {
    id: 'guide', type, v: 1, props: { labels: ['Arrival', 'Rules'] },
    blocks: [{ id: 'words', type: 'text', v: 1, props: { text: 'Use the side gate.' } }, { id: 'group', type: 'box', v: 1, blocks: [heading, picture] }],
  };
  render(<InspectorTabs layer={layer} change={() => {}} openLayer={open} addTo={insert}>{null}</InspectorTabs>);
  const kind = type === 'accordion' ? 'Question' : 'Tab';
  const add = { name: type === 'accordion' ? 'Add block to this answer' : 'Add block to this tab' };
  fireEvent.click(item(kind, 1).getByRole('button', add));
  expect(insert).toHaveBeenCalledWith('words');
  const second = item(kind, 2);
  fireEvent.click(second.getByRole('button', { name: 'Edit Heading: Gate code' }));
  fireEvent.click(second.getByRole('button', { name: 'Edit Picture' }));
  expect(open.mock.calls).toEqual([['title'], ['map']]);
  fireEvent.click(second.getByRole('button', add));
  expect(insert).toHaveBeenLastCalledWith('group');
});
