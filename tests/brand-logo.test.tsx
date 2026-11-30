import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/context/AuthContext';
import { ThemeProvider } from '@/app/providers/ThemeProvider';
import { session } from '@/lib/session';
import Sidebar from '@/components/layout/Sidebar';
import Header from '@/components/layout/Header';
import type { Permission } from '@/types';

/* Owner, 26 Nov 2026: "upar sniff ka logo aana chahiye" - the SniffSpace logo (the app's own main-logo) at the top. */
const RIGHTS: Permission[] = ['dashboard.view', 'customers.view', 'spaces.view', 'spaces.edit', 'dogs.view', 'dogs.edit', 'bookings.view'];

function mount(ui: React.ReactNode) {
  session.set('tok', { id: 1, name: 'Admin', email: 'a@x', role: { id: 1, name: 'Administrator' }, permissions: RIGHTS, avatar: 'A' });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: '1', message: 'ok', type: 'ok', data: session.user }), { status: 200, headers: { 'content-type': 'application/json' } })));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <ThemeProvider>
          <MemoryRouter initialEntries={['/customers']}>{ui}</MemoryRouter>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  vi.unstubAllGlobals();
  session.clear();
});

describe('The SniffSpace logo at the top', () => {
  /* Owner, 26 Nov 2026: "logo ke baju mese admin nikal do" - the logo stands alone, no "Admin" tag beside it. */
  it('the sidebar opens with the logo alone - no Admin tag beside it - linking to the dashboard', () => {
    mount(<Sidebar collapsed={false} onCollapse={() => {}} mobileOpen={false} onMobileClose={() => {}} />);
    const home = screen.getByRole('link', { name: 'SniffSpace Admin - dashboard' });
    expect(home).toHaveAttribute('href', '/');
    expect(within(home).queryByText('Admin')).toBeNull();
    expect(home.textContent).toBe('');
    expect(home.querySelector('img')?.getAttribute('src')).toMatch(/sniffspace-logo/);
  });

  it('the narrow rail keeps the paw (the logo cannot be read at 72 px), still linking home', () => {
    mount(<Sidebar collapsed onCollapse={() => {}} mobileOpen={false} onMobileClose={() => {}} />);
    const home = screen.getByRole('link', { name: 'SniffSpace Admin - dashboard' });
    expect(home.querySelector('img')?.getAttribute('src')).not.toMatch(/sniffspace-logo/);
    expect(within(home).queryByText('Admin')).toBeNull();
  });

  it('the top bar carries the logo for phones, and the New button keeps its name when its word is hidden', () => {
    mount(<Header onMenuClick={() => {}} />);
    const logos = screen.getAllByRole('link', { name: 'SniffSpace Admin - dashboard' });
    expect(logos[0]!.querySelector('img')?.getAttribute('src')).toMatch(/sniffspace-logo/);
    /* jsdom applies no CSS, so the word inside would still name it here: pin the label that survives the phone's display: none. */
    const create = screen.getByRole('button', { name: 'New' });
    expect(create).toHaveAttribute('aria-label', 'New');
    expect(create).toHaveAttribute('aria-haspopup', 'menu');
  });
});
