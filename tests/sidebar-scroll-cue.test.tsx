// CHANGE-3340 - the menu carries the same smart cue as the page (owner, 4 Dec 2026):
// it points down while there are more items below the fold, and turns into "back to
// the top" once the end of the menu is reached. The sidebar hides its scrollbar, so
// without this control a cut-off item reads as the end of the menu.
import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { session } from '@/lib/session';
import Sidebar from '@/components/layout/Sidebar';
import type { Permission } from '@/types';

const ALL: Permission[] = ['dashboard.view', 'bookings.view', 'finance.view', 'spaces.view', 'customers.view', 'incidents.list'];

function mount() {
  session.set('tok', {
    id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: ALL, avatar: 'A',
  });
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <Sidebar collapsed={false} onCollapse={() => {}} mobileOpen={false} onMobileClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  /* The menu itself: the list that scrolls inside the sidebar. */
  return view.container.querySelector('nav') as HTMLElement;
}

/** Gives the menu a height of its own, the way a browser would. */
function sizeMenu(menu: HTMLElement, { content, visible }: { content: number; visible: number }) {
  Object.defineProperties(menu, {
    scrollHeight: { configurable: true, value: content },
    clientHeight: { configurable: true, value: visible },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  globalThis.fetch = vi.fn().mockResolvedValue({
    ok: true, status: 200, json: async () => ({ success: '1', data: {} }),
  }) as unknown as typeof fetch;
});

it('points down while more of the menu is below, and back to the top at the end', () => {
  const menu = mount();
  sizeMenu(menu, { content: 900, visible: 400 });
  const scrollBy = vi.fn();
  const scrollTo = vi.fn();
  Object.assign(menu, { scrollBy, scrollTo });

  fireEvent.scroll(menu);
  fireEvent.click(screen.getByRole('button', { name: 'Scroll down the menu' }));
  expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 344 }));

  menu.scrollTop = 500;
  fireEvent.scroll(menu);
  expect(screen.queryByRole('button', { name: 'Scroll down the menu' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to the top of the menu' }));
  expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
});

it('shows no control when the whole menu already fits', () => {
  const menu = mount();
  sizeMenu(menu, { content: 400, visible: 400 });
  fireEvent.scroll(menu);
  expect(screen.queryByRole('button', { name: 'Scroll down the menu' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Back to the top of the menu' })).toBeNull();
});
