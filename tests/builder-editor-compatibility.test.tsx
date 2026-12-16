import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { session } from '../src/lib/session';
import type { Catalogue } from '../src/modules/builder/api';
import { copyLayer, copyStyle, readLayer, readStyle } from '../src/modules/builder/layerClipboard';
import { InspectorTabs } from '../src/modules/builder/InspectorTabs';
import { cloneLayers } from '../src/modules/app-pages/nativeDesign';
import type { Layer } from '../src/modules/builder/layers';

const catalogue: Catalogue = {
  section: { label: 'Section', holds: true, versions: [1], fields: {} },
  text: { label: 'Text', holds: false, versions: [1], fields: {} },
};
const original: Layer = { id: 'intro', from: 'source', type: 'section', v: 1, style: { gap: 'lg' },
  blocks: [{ id: 'title', from: 'word', type: 'text', v: 1, props: { text: 'Before opening' } }] };
const signIn = (id: number) => localStorage.setItem('sniff-admin-user', JSON.stringify({
  id, role: { id: 1, name: 'Admin' }, permissions: ['builder.edit'],
}));
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sniff-admin-token', 'fixture');
  signIn(14);
});
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

it('keeps unpublished layers and styles private when another editor uses the same browser', () => {
  expect(copyLayer(original)).toBe(true);
  expect(copyStyle(original)).toBe(true);
  expect(readLayer(catalogue)?.blocks?.[0]?.props).toEqual({ text: 'Before opening' });
  expect(readStyle()).toEqual({ gap: 'lg' });
  signIn(17);
  expect(readLayer(catalogue)).toBeNull();
  expect(readStyle()).toBeNull();
  session.clear();
  expect(readLayer(catalogue)).toBeNull();
});

it('refuses older unowned clipboard data and malformed trees', () => {
  localStorage.setItem('sniff-admin-layer-clipboard', JSON.stringify(original));
  localStorage.setItem('sniff-admin-style-clipboard', JSON.stringify({ gap: 'lg' }));
  expect(readLayer(catalogue)).toBeNull();
  expect(readStyle()).toBeNull();
  copyLayer({ ...original, v: '1' as unknown as number });
  expect(readLayer(catalogue)).toBeNull();
  copyLayer({ ...original.blocks![0]!, blocks: original.blocks });
  expect(readLayer(catalogue)).toBeNull();
});

it('gives duplicates new identities without letting a moved copy replace text in an older app', () => {
  const copy = cloneLayers([original])[0]!;
  expect(copy.id).not.toBe(original.id);
  expect(copy.blocks![0]!.id).not.toBe('title');
  expect(copy.from).toBeUndefined();
  expect(copy.blocks![0]!.from).toBeUndefined();
  expect(original.blocks![0]!.from).toBe('word');
  expect(copy.style).toEqual(original.style);
  expect(copy.blocks![0]!.props).toEqual(original.blocks![0]!.props);
});

/**
 * Keeps the inspector mounted while the editor changes one layer's visibility.
 *
 * @returns A controlled editor for an existing layer.
 */
function Inspector() {
  const [layer, setLayer] = useState<Layer>({ ...original, advanced: { hide_on: ['phone'], show_to: 'signed_in' } });
  return <InspectorTabs layer={layer} change={setLayer} initial="advanced">Intro</InspectorTabs>;
}

it('restores the existing phone exclusion when temporarily hiding a section', () => {
  render(<QueryClientProvider client={new QueryClient()}><Inspector /></QueryClientProvider>);
  const toggle = screen.getByRole('switch', { name: 'Show on page' });
  expect(screen.getByLabelText('Phone')).toBeChecked();
  fireEvent.click(toggle);
  expect(screen.getByLabelText('Desktop')).toBeChecked();
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(screen.getByLabelText('Phone')).toBeChecked();
  expect(screen.getByLabelText('Tablet')).not.toBeChecked();
  expect(screen.getByLabelText('Desktop')).not.toBeChecked();
  expect(screen.getByLabelText('Who can see this block')).toHaveValue('signed_in');
});
