import { http } from '@/lib/http';
import type { ListResult } from '@/types';

export interface SpaceAlert {
  id: number; user_id: number; alert_name: string; alert_address: string; alert_postcode: string;
  postcode_distance: number | null; suburb: string; state: string; latitude: number | null; longitude: number | null;
  owner_name: string; owner_email: string | null; identity: 'masked' | 'pending' | 'revealed' | 'missing' | 'unavailable';
  created_date: string | null; updated_date: string | null;
}
export interface SpaceAlertForm {
  user_id?: number; alert_name: string; alert_address: string; postcode_distance: number;
  postcode: string; suburb: string; state: string; latitude: number | null; longitude: number | null;
}
export const alertKeys = { all: ['space-alerts'] as const, list: (key: string) => ['space-alerts', 'list', key] as const, one: (id: number) => ['space-alerts', 'one', id] as const };
export const alertApi = {
  ownerOptions: (params: { search?: string; page?: number; ids?: string }, signal?: AbortSignal) => http.get<ListResult<{ id: number; label: string; detail: string }> & { notice?: string }>('/space-alerts/options/customers', { params, signal }),
  list: (params: Record<string, string | number | string[]>, signal?: AbortSignal) => http.get<ListResult<SpaceAlert> & { notice?: string }>('/space-alerts', { params, signal }),
  one: (id: number, signal?: AbortSignal) => http.get<SpaceAlert>(`/space-alerts/${id}`, { signal }),
  create: (body: SpaceAlertForm) => http.post<{ id: number }>('/space-alerts', body),
  edit: (id: number, body: SpaceAlertForm) => http.put<{ id: number }>(`/space-alerts/${id}`, body),
  remove: (id: number) => http.post<{ id: number }>(`/space-alerts/${id}/delete`, { confirm: 'DELETE' }),
};
