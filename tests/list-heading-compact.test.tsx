// The part of a list screen above its table is kept short so the list starts high on the screen
// (client request, 22 Dec 2026). Heights are measured in a real browser; these tests hold the two
// pieces of markup the compact layout depends on.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageHead } from '@/components/ui/PageHead';
import { StatCard } from '@/components/ui/Card';
import { FilterPanel } from '@/components/common/FilterPanel';
import { ListTool } from '@/components/common/ListTool';
import { IdentityAccessBar } from '@/modules/identity';
import { moduleForPath, screenLabel } from '@/data/modules';
import { MODULE_ROUTES } from '@/modules';
import { roomForList } from '@/components/common/useFitToScreen';

const noop = () => undefined;
const toolbar = <FilterPanel filters={[]} values={{}} onChange={noop} onClear={noop} activeCount={0} search={<input aria-label="Search" />} />;
const exportButton = <ListTool><button type="button">Export CSV</button></ListTool>;

describe('Compact list heading', () => {
  it('keeps the description in the title row, so it can share the title line instead of taking a row of its own', () => {
    render(
      <MemoryRouter>
        <PageHead
          title="Users"
          subtitle="Every guest and host account."
          crumbs={[{ label: 'Operations' }, { label: 'Users' }]}
          actions={<button type="button">New user</button>}
        />
      </MemoryRouter>,
    );
    const title = screen.getByRole('heading', { level: 1, name: 'Users' });
    const description = screen.getByText('Every guest and host account.');
    const action = screen.getByRole('button', { name: 'New user' });
    expect(description.tagName).toBe('P');
    /* The same row holds both, so they can sit on one line. */
    expect(description.parentElement!.contains(title)).toBe(true);
    expect(description.parentElement!.contains(action)).toBe(false);
    /* Read in order: title, what the page is, then its buttons. */
    expect(title.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(description.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a page without a description has no empty paragraph', () => {
    const { container } = render(<MemoryRouter><PageHead title="Users" /></MemoryRouter>);
    expect(container.querySelector('header p')).toBeNull();
  });

  it('a figure card above a list can be asked to be compact; the others keep their size', () => {
    const { container } = render(
      <>
        <StatCard label="Credits" value="$10.00" compact />
        <StatCard label="Debits" value="$2.00" />
      </>,
    );
    const [compact, regular] = Array.from(container.children) as HTMLElement[];
    expect(compact!.dataset.compact).toBe('true');
    expect(regular!.dataset.compact).toBeUndefined();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
  });
});

describe('The top bar already names the page', () => {
  it('a title that only repeats the top bar is kept for screen readers and not drawn', () => {
    render(<MemoryRouter initialEntries={['/customers']}><PageHead title="Users" subtitle="Every guest and host account." crumbs={[{ label: 'Operations' }, { label: 'Users' }]} /></MemoryRouter>);
    const title = screen.getByRole('heading', { level: 1, name: 'Users' });
    expect(title).toHaveClass('visually-hidden');
    /* The description beside the trail is not drawn either (owner, 22 Dec 2026); a screen reader still has it. */
    expect(screen.getByText('Every guest and host account.')).toHaveClass('visually-hidden');
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('names each screen of a record in the top bar: New, View and Edit', () => {
    expect(screenLabel('/customers')).toBe('Users');
    expect(screenLabel('/customers/new')).toBe('New user');
    expect(screenLabel('/customers/501')).toBe('View user');
    expect(screenLabel('/customers/501/edit')).toBe('Edit user');
    expect(screenLabel('/marketing/coupons/7/edit')).toBe('Edit coupon');
    expect(screenLabel('/bookings/calendar')).toBe('Booking calendar');
    expect(screenLabel('/bookings/88')).toBe('View booking');
    /* A screen further down keeps the module's name rather than a guess. */
    expect(screenLabel('/spaces/12/calendar')).toBe('Spaces');
    expect(screenLabel('/nowhere')).toBeUndefined();
  });

  it('never calls a list that lives under a module a record: Space logs, the site parts', () => {
    expect(screenLabel('/spaces/logs')).toBe('Spaces');
    expect(screenLabel('/marketing/pages/site/redirects')).toBe('Pages');
    expect(screenLabel('/marketing/pages/site/header/edit')).toBe('Pages');
    expect(screenLabel('/marketing/pages/new')).toBe('New page');
    expect(screenLabel('/marketing/pages/about-us')).toBe('View page');
    expect(screenLabel('/marketing/pages/about-us/edit')).toBe('Edit page');
    expect(screenLabel('/finance/payouts/41')).toBe('View host payout');
    expect(screenLabel('/finance/payouts/completed/41')).toBe('View host payment');
  });

  it('every registered screen with a fixed name under a module is declared, so it can never be labelled as a record', () => {
    const undeclared = MODULE_ROUTES.flatMap((route) => {
      if (!route.path) return [];
      const address = `/${route.path}`;
      const module = moduleForPath(address);
      if (!module?.noun) return [];
      const first = address.slice(module.path.length).split('/').filter(Boolean)[0];
      return first && !first.startsWith(':') && first !== 'new' && !module.named?.includes(first) ? [address] : [];
    });
    expect(undeclared).toEqual([]);
  });

  it('a record page keeps its own title, which the top bar does not show', () => {
    render(<MemoryRouter initialEntries={['/customers/501']}><PageHead title="Customer 501" crumbs={[{ label: 'Users', to: '/customers' }, { label: 'Customer 501' }]} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Customer 501' })).not.toHaveClass('visually-hidden');
  });

  it('a record page keeps its title, its badge and its description in one column beside the Back arrow', () => {
    /* A long title took the whole row, and the description then started under the arrow (owner, 23 Dec 2026). */
    render(<MemoryRouter initialEntries={['/system/logs/15974']}><PageHead title="Media 11: a file with a very long name uploaded by an admin" subtitle="Entry #15974" aside={<span>Unclassified</span>} crumbs={[{ label: 'Activity logs', to: '/system/logs' }, { label: '#15974' }]} /></MemoryRouter>);
    const words = screen.getByRole('button', { name: 'Back' }).nextElementSibling as HTMLElement;
    expect(Array.from(words.children)).toEqual([screen.getByRole('heading', { level: 1 }), screen.getByText('Unclassified'), screen.getByText('Entry #15974')]);
  });
});

describe('Buttons that act on the list', () => {
  it('Export CSV is shown in the list toolbar, beside the search and filters, not in the page heading', () => {
    render(<MemoryRouter><PageHead title="Dogs" actions={exportButton} />{toolbar}</MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Export CSV' });
    expect(button.closest('header')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Search' }).closest('div')!.parentElement!.contains(button)).toBe(true);
    /* Nothing is left behind in the heading to hold a row open. */
    expect(screen.getByRole('banner').querySelector('button')).toBeNull();
  });

  it('a page without a list toolbar keeps the button in its heading', () => {
    render(<MemoryRouter><PageHead title="Dogs" actions={exportButton} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Export CSV' }).closest('header')).not.toBeNull();
  });
});

describe('Access to real details sits in the top bar', () => {
  afterEach(() => vi.unstubAllGlobals());
  const closed = { success: '1', message: 'ok', type: 'ok', data: { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 } };
  const mount = (page: React.ReactNode) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(closed), { status: 200, headers: { 'content-type': 'application/json' } })));
    return render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <header><div id="identity-access-slot" data-testid="top-bar" /></header>
          <main>{page}</main>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('on a page the strip is drawn in the top bar and takes no room in the page', async () => {
    mount(<IdentityAccessBar />);
    const button = await screen.findByRole('button', { name: 'Show real details' });
    expect(screen.getByTestId('top-bar').contains(button)).toBe(true);
    expect(within(screen.getByRole('main')).queryByText('Real details are hidden')).toBeNull();
    expect(within(screen.getByTestId('top-bar')).getByText('Real details are hidden')).toBeInTheDocument();
  });

  it('inside a popup it stays with the popup, because the top bar is behind it', async () => {
    mount(<div role="dialog" aria-modal="true" aria-label="Pay a host"><IdentityAccessBar /></div>);
    const button = await screen.findByRole('button', { name: 'Show real details' });
    expect(screen.getByRole('dialog').contains(button)).toBe(true);
    expect(screen.getByTestId('top-bar').contains(button)).toBe(false);
  });

  it('two strips on one page show once in the top bar', async () => {
    mount(<><IdentityAccessBar /><IdentityAccessBar /></>);
    await screen.findAllByRole('button', { name: 'Show real details', hidden: true });
    expect(screen.getByTestId('top-bar').querySelectorAll('section')).toHaveLength(1);
  });
});

describe('Back button', () => {
  const page = (
    <Routes>
      <Route path="/customers" element={<p>The list</p>} />
      <Route path="/customers/:id" element={<p>The record</p>} />
      <Route path="/customers/:id/edit" element={<PageHead title="Edit Customer 501" subtitle="Saving returns you to the record." crumbs={[{ label: 'Users', to: '/customers' }, { label: 'Customer 501', to: '/customers/501' }, { label: 'Edit' }]} />} />
    </Routes>
  );

  it('a screen below a list has a Back button; opened directly, it goes up to the record it belongs to', async () => {
    render(<MemoryRouter initialEntries={['/customers/501/edit']}>{page}</MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Edit Customer 501' })).not.toHaveClass('visually-hidden');
    expect(screen.getByText('Saving returns you to the record.')).not.toHaveClass('visually-hidden');
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('The record')).toBeInTheDocument();
  });

  /* Owner, 22 Dec 2026: the Back button sat in front of the breadcrumb and pushed it out of line with the title. */
  it('the Back button leads the page title, and the breadcrumb above starts at the page edge with nothing in front of it', () => {
    render(<MemoryRouter initialEntries={['/customers/501/edit']}>{page}</MemoryRouter>);
    const back = screen.getByRole('button', { name: 'Back' });
    const title = screen.getByRole('heading', { level: 1, name: 'Edit Customer 501' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(back.parentElement).toBe(title.parentElement!.parentElement);
    expect(back.nextElementSibling).toBe(title.parentElement);
    expect(trail.parentElement!.contains(back)).toBe(false);
    expect(trail.previousElementSibling).toBeNull();
    expect(back).toHaveAttribute('title', 'Back');
  });

  it('where the top bar already names the page and the title is not drawn, the Back button leads the breadcrumb instead', () => {
    render(
      <MemoryRouter initialEntries={['/customers/overview']}>
        <Routes>
          <Route path="/customers/overview" element={<PageHead title="Users" subtitle="Everybody who has signed up." crumbs={[{ label: 'Operations' }, { label: 'Users', to: '/customers' }, { label: 'Overview' }]} />} />
        </Routes>
      </MemoryRouter>,
    );
    const back = screen.getByRole('button', { name: 'Back' });
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toHaveClass('visually-hidden');
    expect(back.nextElementSibling).toBe(screen.getByRole('navigation', { name: 'Breadcrumb' }));
  });
});

describe('List toolbar', () => {
  it('holds a page\'s own always-shown controls (a month and year) on the same row as the search', () => {
    render(
      <MemoryRouter>
        <FilterPanel filters={[]} values={{}} onChange={noop} onClear={noop} activeCount={0} search={<input aria-label="Search" />}
          inline={<select aria-label="Month"><option>November</option></select>} />
      </MemoryRouter>,
    );
    const search = screen.getByRole('textbox', { name: 'Search' });
    const month = screen.getByRole('combobox', { name: 'Month' });
    expect(search.closest('div')!.parentElement!.contains(month)).toBe(true);
    expect(search.compareDocumentPosition(month) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('The list fills the screen', () => {
  it('gives the rows exactly the room left under the blocks above and over the footer', () => {
    expect(roomForList({ screenHeight: 900, screenWidth: 1366, top: 250, below: 100 })).toBe(550);
  });
  it('leaves the usual height alone when the room is too small to be useful, and on a phone', () => {
    expect(roomForList({ screenHeight: 600, screenWidth: 1366, top: 250, below: 100 })).toBe(250);
    expect(roomForList({ screenHeight: 589, screenWidth: 1366, top: 250, below: 100 })).toBeNull();
    expect(roomForList({ screenHeight: 900, screenWidth: 780, top: 250, below: 100 })).toBeNull();
    expect(roomForList({ screenHeight: 570, screenWidth: 1366, top: 100, below: 100 })).toBeNull();
    expect(roomForList({ screenHeight: 900, screenWidth: 781, top: 250, below: 100 })).toBe(550);
  });
});
