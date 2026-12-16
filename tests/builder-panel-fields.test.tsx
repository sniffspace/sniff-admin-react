import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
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

it.each(['accordion', 'tabs'])('edits the label and matching body in one step for %s', type => {
  render(<Fields type={type} />);
  const accordion = type === 'accordion';
  const title = accordion ? 'Question' : 'Tab name';
  const content = accordion ? 'Answer' : 'Tab content';
  const current = () => JSON.parse(screen.getByTestId('saved').textContent!) as Layer;
  fireEvent.change(screen.getByLabelText(title + ' 1'), { target: { value: 'When?' } });
  fireEvent.change(screen.getByLabelText(content + ' 1'), { target: { value: 'In June' } });
  fireEvent.click(screen.getByRole('button', { name: accordion ? 'Add question' : 'Add tab' }));
  const node = current();
  expect(node.props?.labels).toEqual(['When?', accordion ? 'Question 2' : 'Tab 2']);
  expect(node.blocks?.[0]?.props?.text).toBe('In June');
  expect(node.blocks?.[1]?.id).not.toBe(node.blocks?.[0]?.id);
  expect(screen.getByLabelText(title + ' 2')).toHaveAttribute('maxlength', accordion ? '300' : '80');
  expect(screen.getByLabelText(content + ' 2')).toHaveAttribute('maxlength', '5000');
  expect(layerFields(node, { [type]: { label: type, fields: { labels: { label: 'Names', kind: 'strings' } }, holds: true, versions: [1] } })).not.toHaveProperty('labels');
});
