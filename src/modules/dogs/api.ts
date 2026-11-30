import { http } from '@/lib/http';
import type { Id, ListResult } from '@/types';

export interface DogOwner {
  id: number; firstname: string; lastname: string | null; email: string | null; mobile: string | null;
  identity: 'masked' | 'ok' | 'unavailable' | 'missing' | 'unreadable';
  /** BUG-2827 - the customer row this dog points at no longer exists (4 live dogs). */
  missing?: boolean;
}
export interface Dog {
  id: number; dogid: number; owner: DogOwner; owner_email?: string; status?: string; name: string; breed: string; gender: string | null;
  size: number | null; size_label: string | null; description: string; birthdate: string | null; weight: number | null;
  vaccinationdate: string | null; desexed: boolean; socialisation: string | number | null;
  energylevel: string | null; training_level: string | null; behaviourtraits: string[];
  favouriteactivities: string[]; photo_url: string | null; draft: boolean; dogwaiver: boolean;
  dogwaivertime: string | null; created: string | null; updated: string | null;
  active: boolean; suspended: boolean; suspension_unknown: boolean; vaccination_expired: boolean; avg_rating: number; total_review: number;
}
export type DogList = ListResult<Dog> & { identity_revealed: boolean; notice: string | null };
export type DogRecord = { dog: Dog; identity_revealed: boolean; notice: string | null };
export interface DogEdit {
  name: string; breed: string | null; description: string | null; birthdate: string | null;
  vaccinationdate: string | null; gender: string | null; size: number | null; weight: number | null;
  desexed: boolean; socialisation: number | null; energylevel: string | null; training_level: string | null;
  behaviourtraits: string[]; favouriteactivities: string[];
}
export interface DogOptions {
  gender: { value: string; label: string }[]; size: { value: number; label: string }[];
  status: { value: string; label: string }[]; suspension: { value: string; label: string }[]; vaccination: { value: string; label: string }[];
  energy: string[]; training: string[]; behaviour: string[]; activities: string[];
  limits: { name: number; breed: number; description: number; weight: number };
}
type Params = Record<string, string | number | string[]>;
export const dogsApi = {
  options: (signal?: AbortSignal) => http.get<DogOptions>('/dogs/options', { signal }),
  list: (params: Params, signal?: AbortSignal) => http.get<DogList>('/dogs', { params, signal }),
  one: (id: Id, signal?: AbortSignal) => http.get<DogRecord>(`/dogs/${id}`, { signal }),
  status: (id: Id, active: boolean) => http.patch<{ id: number; active: boolean; changed: boolean }>(`/dogs/${id}/status`, { active }),
  edit: (id: Id, body: Partial<DogEdit> & Pick<DogEdit, 'name'>, photo?: File | null) => {
    if (!photo) return http.put<{ id: number; changed: boolean }>(`/dogs/${id}`, body);
    const data = new FormData();
    data.append('data', JSON.stringify(body));
    data.append('photo', photo);
    return http.put<{ id: number; changed: boolean }>(`/dogs/${id}`, data, { timeoutMs: 60_000 });
  },
  create: (body: { owner_id: number; name: string; birthdate: string; gender: string; vaccinationdate: string; size: number; breed?: string; weight?: number | null; description?: string }) =>
    http.post<{ id: number; dogid: number }>('/dogs', body),
  remove: (id: Id) => http.post<{ id: number; photos_removed: number; photos_note: string | null }>(`/dogs/${id}/delete`, { confirm: 'DELETE' }),
  exportCsv: (params: Params) => { const { page: _page, per_page: _perPage, ...filters } = params; return http.download('/dogs/export.csv', { params: filters }); },
};
export const dogKeys = { all: ['dogs'] as const, options: ['dogs', 'options'] as const,
  list: (key: string) => ['dogs', 'list', key] as const, one: (id: Id) => ['dogs', 'one', id] as const };
