import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { builderApi } from '../src/modules/builder/api';
import { LayerAppearance } from '../src/modules/builder/LayerAppearance';

it('loads styles on demand and lets an editor clear an unavailable phone value', async () => {
  const styles = vi.spyOn(builderApi, 'styles').mockResolvedValue({
    align: ['left', 'centre', 'right'],
    gap: ['space.sm', 'space.lg'],
  });
  const change = vi.fn();
  const layer = { id: 's', type: 'section', v: 1, style: { align: 'center', gap: { phone: 'space.2', desktop: 'space.lg' } } };
  const user = userEvent.setup();
  try {
    render(<QueryClientProvider client={new QueryClient()}>
      <LayerAppearance layer={layer} change={change} />
    </QueryClientProvider>);
    expect(styles).not.toHaveBeenCalled();
    await user.click(screen.getByText('Appearance and visibility'));
    expect(await screen.findByRole('combobox', { name: /^Align/i })).toHaveValue('centre');
    const allGaps = screen.getByRole('combobox', { name: /^Gap/i });
    expect(allGaps).toHaveDisplayValue('Device settings');
    await user.selectOptions(allGaps, 'Default');
    expect(change).toHaveBeenCalledWith({ ...layer, style: { align: 'center' } });
    // The device is one of four labelled choices, so none of them hides in a list.
    await user.click(within(screen.getByRole('group', { name: 'Style for' })).getByRole('radio', { name: 'Phone' }));
    const gap = screen.getByRole('combobox', { name: /^Gap/i });
    expect(gap).toHaveDisplayValue(/Unavailable/);
    await user.selectOptions(gap, '');
    expect(change).toHaveBeenCalledWith({ ...layer, style: { align: 'center', gap: { desktop: 'space.lg' } } });
    expect(styles).toHaveBeenCalledTimes(1);
  } finally {
    styles.mockRestore();
  }
});
