import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import ChatWorkspace from '@/modules/chat/ChatWorkspace';
import { chatApi } from '@/modules/chat/api';
import type { ChatMessage } from '@/modules/chat/api';

vi.mock('@/context/useAuth', () => ({ useAuth: () => ({ can: () => true }) }));
vi.mock('@/modules/identity', () => ({ IdentityAccessBar: () => null, useIdentityAccess: () => ({ revealed: true }) }));

const conversation = {
  id: 7, guest: { id: null, name: 'Unknown guest', identity: 'missing' as const },
  host: { id: 9, name: 'Host nine', identity: 'masked' as const }, booking_number: '', space_name: '', masters: [],
};
const message: ChatMessage = { id: 42, sender: 'Guest', text: 'At the gate', image: '', sender_id: 1, chat_id: 7,
  receiver_id: 9, type: 'text', edited_at: null, deleted_at: null, reply_id: null, reply_text: '', sent_at: '2026-12-04T01:00:00Z', read: true };
const empty = { rows: [], page: 1, per_page: 25, total: 0, total_pages: 0 };

it('opens Active first and requests Archive page one without discarding search', async () => {
  vi.mocked(chatApi.list).mockResolvedValue({ ...empty, tabs: [
    { value: 'no', label: 'Active', count: 3 }, { value: 'yes', label: 'Archive', count: 1 },
  ] });
  openChat('/communication/chat?q=park');
  const archive = await screen.findByRole('tab', { name: /Archive/ });
  expect(chatApi.list).toHaveBeenCalledWith(expect.objectContaining({ archived: 'no', search: 'park' }), expect.anything());
  fireEvent.click(archive);
  await waitFor(() => expect(chatApi.list).toHaveBeenCalledWith(expect.objectContaining({ archived: 'yes', page: 1, search: 'park' }), expect.anything()));
});

function openChat(path = '/communication/chat/7') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/communication/chat/:id?" element={<ChatWorkspace />} />
  </Routes></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.spyOn(chatApi, 'list').mockResolvedValue(empty);
  vi.spyOn(chatApi, 'one').mockResolvedValue(conversation);
  vi.spyOn(chatApi, 'messages').mockResolvedValue({ ...empty, rows: [message], total: 1, total_pages: 1, has_more: false, next_before_id: null });
});
afterEach(() => vi.restoreAllMocks());

it('omits pagination for an empty inbox', async () => {
  openChat('/communication/chat');
  await screen.findByText(/No conversations found/);
  expect(screen.queryByText('1 / 0')).not.toBeInTheDocument();
});

it('opens a thread without making messages wait for the participant lookup', async () => {
  vi.mocked(chatApi.one).mockReturnValue(new Promise(() => {}));
  openChat();
  await waitFor(() => expect(chatApi.messages).toHaveBeenCalled());
});

it('preserves the route back to the inbox when a selected conversation fails', async () => {
  vi.mocked(chatApi.one).mockRejectedValue(new Error('Unavailable'));
  openChat('/communication/chat/7?status=1');
  await screen.findByText('Unavailable');
  expect(screen.getByRole('link', { name: 'Back to conversations' })).toHaveAttribute('href', '/communication/chat?status=1');
});

it('gives message times machine-readable values and omits broken participant links', async () => {
  const view = openChat();
  await screen.findByText(message.text);
  fireEvent.click(screen.getByRole('button', { name: 'Conversation details' }));
  expect(view.container.querySelector('a[href$="/null"]')).toBeNull();
  expect(screen.getByRole('link', { name: /Host nine/ })).toHaveAttribute('href', '/customers/9');
  expect(view.container.querySelector('article time')).toHaveAttribute('datetime', new Date('2026-12-04T01:00:00Z').toISOString());
});

it('closes message actions with Escape and returns focus to the trigger', async () => {
  openChat();
  const options = await screen.findByRole('button', { name: 'Options for message 42' });
  fireEvent.click(options);
  expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(options).toHaveFocus();
});
