import { http } from '@/lib/http';
import type { ListResult } from '@/types';

export interface ChatPerson { id: number | null; name: string; identity: 'masked' | 'revealed' | 'missing' | 'unavailable' }
export interface ChatRow {
  last_space_time?: string | null; started_space_time?: string | null;
  id: number; guest_name: string; host_name: string; guest: ChatPerson; host: ChatPerson; last_activity: string | null; started_at: string | null;
  status: string; archived: boolean; thread_count: number; message_count: number; preview: string;
  booking_number: string; booking_row_id: number | null; space_name: string; space_id: number | null;
}
export interface ChatMaster { id: number; booking_id: number | null; booking_row_id: number | null; booking_number: string; space_id: number | null; space_name: string; status: string; archived: boolean; started_at: string | null; last_activity: string | null }
export interface ChatConversation { id: number; guest: ChatPerson; host: ChatPerson; booking_number: string; space_name: string; masters: ChatMaster[] }
export interface ChatMessage {
  sent_space_time?: string | null;
  id: number; chat_id: number; sender_id: number; receiver_id: number | null; sender: string; type: string;
  text: string; image: string; edited_at: string | null; deleted_at: string | null;
  reply_id: number | null; reply_text: string; sent_at: string; read: boolean;
}

export const chatKeys = {
  all: ['chat'] as const,
  list: (key: string) => ['chat', 'list', key] as const,
  one: (id: number) => ['chat', 'one', id] as const,
  messages: (id: number, page: number) => ['chat', 'messages', id, page] as const,
};
export const chatApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<ChatRow> & { notice?: string }>('/chat', { params, signal }),
  participantOptions: (kind: 'guests' | 'hosts', params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) =>
    http.get<ListResult<{ id: number; label: string; detail: string }> & { notice?: string }>(`/chat/options/${kind}`, { params, signal }),
  spaceOptions: (params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) =>
    http.get<ListResult<{ id: number; label: string; detail: string }>>('/chat/options/spaces', { params, signal }),
  bookingOptions: (params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) =>
    http.get<ListResult<{ id: number; label: string; detail: string }>>('/chat/options/bookings', { params, signal }),
  one: (id: number, signal?: AbortSignal) => http.get<ChatConversation>(`/chat/${id}`, { signal }),
  messages: (id: number, beforeId: number | null, search: string, signal?: AbortSignal) => http.get<ListResult<ChatMessage> & { has_more: boolean; next_before_id: number | null }>(`/chat/${id}/messages`, { params: { before_id: beforeId, limit: 50, search }, signal }),
  edit: (id: number, messageId: number, text: string) => http.put<{ id: number }>(`/chat/${id}/messages/${messageId}`, { text }, { quiet: true }),
  remove: (id: number, messageId: number) => http.post<{ id: number }>(`/chat/${id}/messages/${messageId}/delete`, { confirm: 'DELETE' }, { quiet: true }),
  exportCsv: (id: number, range?: { from?: string; to?: string }) => http.download(`/chat/${id}/export`, { params: { from: range?.from, to: range?.to } }),
};
