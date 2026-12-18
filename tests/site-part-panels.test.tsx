import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { FooterFields } from '@/modules/builder/FooterFields';
import { MenuFields, NoticeFields, SocialFields } from '@/modules/builder/MenuFields';
import { SitePartNavigator } from '@/modules/builder/SitePartTools';
import type { MenuGroup } from '@/modules/builder/layers';

/* The header and footer tools: each part opens straight on its own settings, and a menu link is edited
   where it stands in the list, the way a list item is edited in other page builders. */

const menu: MenuGroup[] = [{ slot: 'primary', title: 'Browse', links: [
  { label: 'Find a space', target: '/find-space' },
  { label: 'Support', target: '/support', children: [{ label: 'Safety', target: '/safety' }] },
  { label: 'News', target: '/news' },
] }];

/**
 * Keeps the menu's changes the way the editor does.
 *
 * @returns The menu settings over a live copy of the menu.
 */
function Menu() {
  const [groups, setGroups] = useState(menu);
  return <MenuFields part="header" groups={groups} change={setGroups} />;
}

test('a menu link opens its settings where it was pressed, and the same press closes them', async () => {
  const user = userEvent.setup();
  render(<Menu />);
  const link = screen.getByRole('button', { name: 'Edit Support Everyone' });
  expect(link).toHaveAttribute('aria-expanded', 'false');
  await user.click(link);
  expect(link).toHaveAttribute('aria-expanded', 'true');
  expect(link).toHaveFocus();
  const label = within(link.parentElement!).getByLabelText('Link label');
  expect(label).toHaveValue('Support');
  await user.click(link);
  expect(link).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByLabelText('Link label')).toBeNull();
});

test('moving a link keeps the keyboard on the same button until the link is at the end', async () => {
  const user = userEvent.setup();
  render(<Menu />);
  await user.click(screen.getByRole('button', { name: 'Edit News Everyone' }));
  await user.click(screen.getByRole('button', { name: 'Move link up' }));
  expect(screen.getByRole('button', { name: 'Move link up' })).toHaveFocus();
  expect(screen.getByLabelText('Link label')).toHaveValue('News');
  await user.keyboard('{Enter}');
  // The link is first now, so its up button is off: the keyboard goes to the one that still works.
  expect(screen.getByRole('button', { name: 'Move link up' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Move link down' })).toHaveFocus();
  const names = screen.getAllByRole('button', { name: /^Edit / }).map(button => button.getAttribute('aria-label'));
  expect(names).toEqual(['Edit News Everyone', 'Edit Find a space Everyone', 'Edit Support Everyone', 'Edit Safety Everyone']);
});

test('a new link opens on its empty name, ready to type', async () => {
  const user = userEvent.setup();
  render(<Menu />);
  await user.click(screen.getByRole('button', { name: 'Add link' }));
  expect(screen.getByRole('button', { name: 'Edit Untitled link Everyone' })).toHaveAttribute('aria-expanded', 'true');
  await vi.waitFor(() => expect(screen.getByLabelText('Link label')).toHaveFocus());
});

test('one part of the header or footer opens straight on its settings, with no second heading to open', () => {
  const notice = { enabled: true, text: 'Dogs welcome', link_text: '', url: '' };
  const { container, rerender } = render(<NoticeFields notice={notice} onChange={vi.fn()} />);
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByRole('switch', { name: 'Show top bar' })).toBeChecked();
  rerender(<FooterFields focus="apps" value={{ show_apple: false }} change={vi.fn()} />);
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByRole('switch', { name: 'Show App Store' })).not.toBeChecked();
  expect(screen.queryByLabelText('Copyright text')).toBeNull();
  rerender(<FooterFields focus="support" value={{}} change={vi.fn()} />);
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByRole('switch', { name: 'Show support note' })).not.toBeChecked();
  rerender(<SocialFields social={{ facebook: '' }} onChange={vi.fn()} />);
  expect(container.querySelector('details')).toBeNull();
  expect(screen.getByRole('switch', { name: 'Customise Facebook link' })).toBeChecked();
});

test('all footer settings together are folded by part, each part once', () => {
  const { container } = render(<FooterFields value={{}} change={vi.fn()} />);
  const parts = [...container.querySelectorAll('summary')].map(summary => summary.textContent);
  expect(parts).toEqual(['Logo and columns', 'App downloads', 'Popular locations', 'Copyright and links', 'Phone navigation', 'Support noteHidden']);
  expect([...container.querySelectorAll('details')].every(part => !part.open)).toBe(true);
});

test('the header tools add a menu and a section with the same buttons as the layers list', async () => {
  const user = userEvent.setup();
  const open = vi.fn(); const change = vi.fn(); const addSection = vi.fn();
  render(<SitePartNavigator part="header" content={{ sections: [], navigation: menu }} change={change} member={false} audience={vi.fn()} open={open} addSection={addSection} />);
  await user.click(screen.getByRole('button', { name: 'Add mobile menu group' }));
  expect(change).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith('menu:mobile.0');
  await user.click(screen.getByRole('button', { name: 'Add section' }));
  expect(addSection).toHaveBeenCalledTimes(1);
});

test('a long footer message is shown whole, and stays one paragraph', () => {
  const change = vi.fn();
  render(<FooterFields focus="locations" value={{}} change={change} />);
  const message = screen.getByLabelText('Error message');
  expect(message.tagName).toBe('TEXTAREA');
  expect(screen.getByLabelText('Locations heading').tagName).toBe('INPUT');
  fireEvent.change(message, { target: { value: 'Location counts are unavailable.\n  Please try again.' } });
  expect(change).toHaveBeenCalledWith({ popular_locations_error: 'Location counts are unavailable. Please try again.' });
});
