import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PawLoader } from '@/components/common/PawLoader';
import { TableSkeleton } from '@/components/common/States';

describe('loading layouts', () => {
  it('uses a compact skeleton inside sections and dialogs', () => {
    const { container } = render(<PawLoader layout="section" label="Loading bank details" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading bank details');
    expect(container.querySelector('[data-skeleton="section"]')).toBeInTheDocument();
    expect(container.querySelector('[data-skeleton-card]')).toBeNull();
  });

  it('keeps a standalone loading table accessible and reserves its header', () => {
    const { container } = render(<TableSkeleton rows={3} columns={4} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Loading rows/i);
    const table = container.querySelector('table')!;
    expect(table.tHead?.rows[0]?.cells.length).toBe(4);
    expect(table.tBodies[0]?.rows.length).toBe(3);
    expect(within(table).queryByRole('button')).toBeNull();
  });
});
