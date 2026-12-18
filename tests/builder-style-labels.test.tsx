import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { builderApi } from '../src/modules/builder/api';
import { LayerAppearance } from '../src/modules/builder/LayerAppearance';
import { hiddenEverywhere, showLayer, type Layer } from '../src/modules/builder/layers';
import { choiceLabel, settingApplies, settingLabel } from '../src/modules/builder/styleLabels';

afterEach(() => vi.restoreAllMocks());

const TOKENS = {
  colour: ['text.primary', 'brand.primary'], text_size: ['size.md'], background: ['surface.warm', 'brand.primary'],
  spacing_top: ['space.none', 'space.2xl'], height: ['height.md'], radius: ['radius.md', 'radius.full'],
  picture_fit: ['fit.cover'], align: ['left', 'centre'], brand_new: ['thing.one_two'],
};
const show = (layer: Layer, tab: 'layout' | 'style') => {
  vi.spyOn(builderApi, 'styles').mockResolvedValue(TOKENS);
  return render(<QueryClientProvider client={new QueryClient()}><LayerAppearance layer={layer} tab={tab} change={vi.fn()} /></QueryClientProvider>);
};

it('names a choice by what it does, in pixels where it is a size', () => {
  expect(choiceLabel('spacing_top', 'space.2xl')).toBe('16 px');
  expect(choiceLabel('spacing_top', 'space.none')).toBe('None');
  expect(choiceLabel('text_size', 'size.7xl')).toBe('48 px');
  expect(choiceLabel('radius', 'radius.full')).toBe('Fully round');
  expect(choiceLabel('align', 'centre')).toBe('Centre');
  expect(choiceLabel('background', 'surface.warm')).toBe('Warm sand');
});

it('tells the two brand greens apart: one fills a box, one is dark enough to read', () => {
  expect(choiceLabel('background', 'brand.primary')).toBe('Brand green');
  expect(choiceLabel('colour', 'brand.primary')).toBe('Brand green (readable)');
});

it('still shows a setting or a choice a newer server adds, in plain words', () => {
  expect(settingLabel('brand_new')).toBe('Brand new');
  expect(choiceLabel('brand_new', 'thing.one_two')).toBe('Thing one two');
});

it('offers a spacer its height and nothing that would change nothing', async () => {
  show({ id: 's', type: 'spacer', v: 1 }, 'layout');
  expect(await screen.findByRole('combobox', { name: 'Height' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Space above' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Align' })).toBeNull();
});

it('keeps the words settings off a box and the picture settings off everything but a picture', async () => {
  show({ id: 'b', type: 'box', v: 1 }, 'style');
  expect(await screen.findByRole('combobox', { name: 'Background' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Text colour' })).toBeNull();
  expect(screen.queryByRole('combobox', { name: 'Picture fit' })).toBeNull();
  expect(settingApplies('picture', 'picture_fit')).toBe(true);
  expect(settingApplies('heading', 'colour')).toBe(true);
  expect(settingApplies('unknown_new_block', 'colour')).toBe(true);
});

it('stores the token and shows the plain name', async () => {
  const change = vi.fn();
  vi.spyOn(builderApi, 'styles').mockResolvedValue(TOKENS);
  const layer: Layer = { id: 'h', type: 'heading', v: 1 };
  render(<QueryClientProvider client={new QueryClient()}><LayerAppearance layer={layer} tab="layout" change={change} /></QueryClientProvider>);
  const above = await screen.findByRole('combobox', { name: 'Space above' });
  expect(within(above).getByRole('option', { name: '16 px' })).toHaveValue('space.2xl');
  await userEvent.setup().selectOptions(above, '16 px');
  expect(change).toHaveBeenCalledWith({ ...layer, style: { spacing_top: 'space.2xl' } });
});

it('groups the settings under headings an admin can scan', async () => {
  show({ id: 'h', type: 'heading', v: 1 }, 'style');
  expect(await screen.findByRole('group', { name: 'Text' })).toBeVisible();
  expect(within(screen.getByRole('group', { name: 'Box' })).getByRole('combobox', { name: 'Rounded corners' })).toBeVisible();
  expect(within(screen.getByRole('group', { name: 'More' })).getByRole('combobox', { name: 'Brand new' })).toBeVisible();
});

it('hides a part on every device and shows it again without losing its other settings', () => {
  const layer: Layer = { id: 'a', type: 'text', v: 1, advanced: { label: 'Intro', show_to: 'signed_in', hide_on: ['phone'] } };
  expect(hiddenEverywhere(layer)).toBe(false);
  const hidden = showLayer(layer, false);
  expect(hiddenEverywhere(hidden)).toBe(true);
  expect(hidden.advanced).toMatchObject({ label: 'Intro', show_to: 'signed_in' });
  expect(showLayer(hidden, true).advanced).toEqual({ label: 'Intro', show_to: 'signed_in', hide_on: [] });
  expect(hiddenEverywhere({ id: 'b', type: 'text', v: 1 })).toBe(false);
});
