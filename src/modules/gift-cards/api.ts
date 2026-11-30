import { http } from '@/lib/http';
import type { Id, ListResult } from '@/types';

export interface GiftCard {
  id: number; coupen_code: string; price_cents: number; used_cents: number; remaining_cents: number;
  from_first_name: string; from_last_name: string; from_email: string; from_number: string;
  to_first_name: string; to_last_name: string; to_email: string;
  occasion: string | null; message: string | null; created: string; expire_date: string; scheduled_date: string | null; sent_at: string | null;
  transaction_id: string; payment_type: number; can_delete: boolean; identity: 'masked' | 'revealed'; status?: string;
}
export interface GiftHistory { id: number; created: string; kind: 'use' | 'restore'; change_cents: number; booking_id: number | null; booking_code: string | null; link_status: 'linked' | 'missing' | 'unlinked' }
export interface GiftCardRecord extends GiftCard { history: GiftHistory[]; history_total: number; history_page: number; history_per_page: number; history_mismatch_cents: number; booking_count: number }
export type GiftCardList = ListResult<GiftCard>;
export type GiftCardDetails = Pick<GiftCard, 'from_first_name' | 'from_last_name' | 'from_email' | 'from_number' | 'to_first_name' | 'to_last_name' | 'to_email' | 'occasion' | 'message'>;
export type GiftCardEdit = Partial<GiftCardDetails> & { scheduled_date?: string | null; expire_date?: string };
export type GiftCardCreate = GiftCardDetails & { price: number; scheduled_date: string | null; payment_reference: string };

type StatusCard = Pick<GiftCard, 'price_cents' | 'used_cents' | 'remaining_cents' | 'expire_date' | 'scheduled_date'>;
export function giftCardStatus(card: StatusCard, today: string): string {
  if (card.expire_date < today) return 'Expired';
  if (card.scheduled_date && card.scheduled_date > today) return 'Scheduled';
  if (card.remaining_cents <= 0) return 'Used';
  return card.used_cents > 0 ? 'Partly used' : 'Available';
}

export const giftCardKeys = { all: ['gift-cards'] as const, list: (key: string) => ['gift-cards', 'list', key] as const, one: (id: Id, historyPage = 1) => ['gift-cards', 'one', id, historyPage] as const };
export const giftCardsApi = {
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<GiftCardList>('/gift-cards', { params, signal }),
  one: (id: Id, signal?: AbortSignal, historyPage = 1) => http.get<GiftCardRecord>(`/gift-cards/${id}`, { signal, params: { history_page: historyPage } }),
  create: (body: GiftCardCreate) => http.post<GiftCard>('/gift-cards', body),
  edit: (id: Id, body: GiftCardEdit) => http.put<GiftCard>(`/gift-cards/${id}`, body),
  remove: (id: Id, refund_reference: string, reason: string) => http.post<{ id: number }>(`/gift-cards/${id}/delete`, { confirm: 'DELETE', refund_reference, reason }),
};
