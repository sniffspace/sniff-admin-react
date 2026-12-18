import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DesignLibrary } from '../src/modules/builder/DesignLibrary';

it('finds a single Video block using provider names and file types', () => {
  const insert = vi.fn();
  const catalogue = { video: { versions: [1], fields: {}, holds: false, label: 'Video' } };
  render(<QueryClientProvider client={new QueryClient()}>
    <DesignLibrary mode="blocks" catalogue={catalogue} initialName="" canSave={false}
      onClose={vi.fn()} onAdd={insert} onInsert={vi.fn()} makeFile={vi.fn()} />
  </QueryClientProvider>);
  const field = screen.getByRole('searchbox', { name: 'Search designs' });
  for (const query of ['Video', 'YouTube', 'vimeo', 'mp4', 'webm', 'mov']) {
    fireEvent.change(field, { target: { value: query } });
    expect(screen.getByRole('button', { name: 'Video' })).toBeVisible();
  }
  fireEvent.click(screen.getByRole('button', { name: 'Video' }));
  expect(insert).toHaveBeenCalledOnce();
  expect(insert).toHaveBeenCalledWith('video');
});
