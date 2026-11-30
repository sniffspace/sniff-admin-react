import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import { GlobalLoader, ScreenLoader } from '@/components/common/ScreenLoader';
import { PawLoader } from '@/components/common/PawLoader';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ScreenLoader (the app\'s paw loader)', () => {
  it('waits 250 ms, covers the window, stays at least 300 ms, then fades out', () => {
    const { rerender } = render(<ScreenLoader visible />);
    act(() => vi.advanceTimersByTime(240));
    expect(screen.queryByRole('progressbar')).toBeNull();
    act(() => vi.advanceTimersByTime(20));
    const veil = screen.getByRole('progressbar', { name: 'Loading' });
    expect(veil.parentElement).toBe(document.body);
    rerender(<ScreenLoader visible={false} />);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(300));
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('a quick answer (under 250 ms) never shows it', () => {
    const { rerender } = render(<ScreenLoader visible />);
    act(() => vi.advanceTimersByTime(100));
    rerender(<ScreenLoader visible={false} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('GlobalLoader', () => {
  function Page({ silent, save }: { silent?: boolean; save?: boolean }) {
    useQuery({ queryKey: ['slow', silent], queryFn: () => new Promise(() => {}), meta: silent ? { silent: true } : undefined });
    const m = useMutation({ mutationFn: () => new Promise(() => {}) });
    if (save && m.isIdle) m.mutate();
    return null;
  }
  const mount = (el: React.ReactNode) => {
    const router = createMemoryRouter([{ path: '/', element: <>{el}<GlobalLoader /></> }]);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  };

  /* Owner, 26 Nov 2026: "skeleton missing hai" - loading data shows the page's own skeleton in place
     (TableSkeleton / PageSkeleton); the full-window paw no longer covers it. */
  it('does NOT cover the window while data is loading - the page shows its skeleton instead', () => {
    mount(<Page />);
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole('progressbar')).toBeNull();
    /* Owner, 30 Nov 2026: a loader whenever the server is doing anything - a read shows the slim top bar. */
    expect(screen.getByTestId('server-bar')).toBeInTheDocument();
  });

  it('shows while something is being saved', () => {
    mount(<Page silent save />);
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('a query marked silent does not show it', () => {
    mount(<Page silent />);
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByTestId('server-bar')).toBeNull();
  });
});

describe('PawLoader inside a page', () => {
  /* Owner, 26 Nov 2026: a record page draws its skeleton while it loads (it used to leave an empty box under the paw). */
  it('draws a page skeleton at once, and tells screen readers what is loading', () => {
    const { container } = render(<PawLoader label="Loading the customer…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading the customer…');
    expect(container.querySelector('[data-skeleton="page"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-skeleton="page"] [data-skeleton-card]').length).toBeGreaterThan(0);
  });

  it('the full-window and overlay forms keep the paw', () => {
    const { container } = render(<PawLoader fullPage label="Signing in…" delayMs={0} />);
    expect(container.querySelector('[data-skeleton="page"]')).toBeNull();
  });
});
