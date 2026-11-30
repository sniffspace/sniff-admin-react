import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SliderFilter } from '@/components/common/SliderFilter';
import { MinimumRating } from '@/components/common/StarRatingFilter';
import { IncidentStatusBadge } from '@/modules/incidents/IncidentStatusBadge';
import { upperFirst } from '@/lib/format';
import type { NumberRange } from '@/types';

describe('Admin search filters', () => {
  it('supports open-ended prices beyond the slider and validates the order of the limits', () => {
    const change = vi.fn();
    function Prices() {
      const [range, setRange] = useState<NumberRange>({});
      return <SliderFilter label="Hourly price" floor={0} ceiling={200} step={1} limit={100000}
        range={range} onChange={next => { change(next); setRange(next ?? {}); }} />;
    }
    render(<Prices />);
    const min = screen.getByRole('spinbutton', { name: 'Hourly price minimum' });
    fireEvent.change(min, { target: { value: '350' } });
    fireEvent.blur(min);
    expect(change).toHaveBeenLastCalledWith({ min: 350, max: undefined });
    const max = screen.getByRole('spinbutton', { name: 'Hourly price maximum' });
    fireEvent.change(max, { target: { value: '25' } });
    fireEvent.blur(max);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('applies the selected half star and reflects a reset', () => {
    const change = vi.fn();
    const page = render(<MinimumRating label="Minimum rating" value="" onChange={change} />);
    const half = screen.getByRole('radio', { name: '3.5 stars' });
    fireEvent.click(half);
    expect(change).toHaveBeenCalledWith('3.5');
    page.rerender(<MinimumRating label="Minimum rating" value="3.5" onChange={change} />);
    expect(half).toBeChecked();
    page.rerender(<MinimumRating label="Minimum rating" value="" onChange={change} />);
    expect(half).not.toBeChecked();
    expect(screen.getByText('Any rating')).toBeInTheDocument();
  });

  it('keeps distinct status colours, readable labels and the original name casing after the first letter', () => {
    const view = render(<><IncidentStatusBadge status="new" /><IncidentStatusBadge status="reviewed" /><IncidentStatusBadge status="closed" /></>);
    expect(new Set(['New', 'Reviewed', 'Closed'].map(label => view.getByText(label).className)).size).toBe(3);
    expect([upperFirst(' uBed '), upperFirst('PayPal'), upperFirst('éva'), upperFirst(null)]).toEqual(['UBed', 'PayPal', 'Éva', '']);
  });
});
