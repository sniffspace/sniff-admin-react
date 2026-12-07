import { http } from '@/lib/http';
import type { Id, ListResult, StatusDef } from '@/types';

export interface DogOwner {
  id: number; firstname: string; lastname: string | null; email: string | null; mobile: string | null;
  /* 'pending': after the access code, still being read by the server - the masked copy shows for a moment. */
  identity: 'masked' | 'pending' | 'ok' | 'unavailable' | 'missing' | 'unreadable';
  /** BUG-2827 - the customer row this dog points at no longer exists (4 live dogs). */
  missing?: boolean;
}
/** A dog's status as the API works it out (one SQL expression for the badge, the filter and the sort). */
export type DogState = 'active' | 'vaccination' | 'suspended' | 'review' | 'inactive' | 'draft';
export interface Dog {
  id: number; dogid: number; owner: DogOwner; owner_email?: string; state: DogState; name: string; breed: string; gender: string | null;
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
  /** Switched on (bookable when nothing else stops it) or off - myAdmin's Status switch. */
  active: boolean;
  /** Suspended or not - myAdmin's "Profile status" (Suspend / Resume). */
  suspended: boolean;
}
/** What a new dog is created with (POST /dogs); it always starts switched off. */
export interface DogCreate {
  owner_id: number; name: string; birthdate: string; gender: string; vaccinationdate: string; size: number;
  breed?: string; weight: number | null; description?: string; desexed: boolean; socialisation?: number;
  energylevel?: string; training_level?: string; behaviourtraits?: string[]; favouriteactivities?: string[];
}
export interface DogOptions {
  state: { value: DogState; label: string }[];
  gender: { value: string; label: string }[]; size: { value: number; label: string }[];
  status: { value: string; label: string }[]; suspension: { value: string; label: string }[]; vaccination: { value: string; label: string }[];
  energy: string[]; training: string[]; behaviour: string[]; activities: string[];
  limits: { name: number; breed: number; description: number; weight: number; breed_min: number; description_min: number };
  /** The words the server refuses (the app's lists), for the form to say so before sending. */
  blocked_words: { name: string[]; free_text: string[] };
}
type Params = Record<string, string | number | string[]>;
export interface DogEvent { id: number; when: string | null; action: string; actor: string; changed: string[]; summary: string | null }
export const dogsApi = {
  history: (id: Id, page: number, per_page: number, signal?: AbortSignal) =>
    http.get<ListResult<DogEvent>>(`/dogs/${id}/history`, { params: { page, per_page }, signal }),
  options: (signal?: AbortSignal) => http.get<DogOptions>('/dogs/options', { signal }),
  list: (params: Params, signal?: AbortSignal) => http.get<DogList>('/dogs', { params, signal }),
  one: (id: Id, signal?: AbortSignal) => http.get<DogRecord>(`/dogs/${id}`, { signal }),
  status: (id: Id, active: boolean) => http.patch<{ id: number; active: boolean; changed: boolean }>(`/dogs/${id}/status`, { active }),
  /* The edit and new-dog pages show their own toast for every outcome (one message per save), so these two
     calls do not add the automatic one. */
  edit: (id: Id, body: Partial<DogEdit> & Pick<DogEdit, 'name'>, photo?: File | null) => {
    if (!photo) return http.put<{ id: number; changed: boolean }>(`/dogs/${id}`, body, { quiet: true });
    const data = new FormData();
    data.append('data', JSON.stringify(body));
    data.append('photo', photo);
    return http.put<{ id: number; changed: boolean }>(`/dogs/${id}`, data, { timeoutMs: 60_000, quiet: true });
  },
  create: (body: DogCreate) => http.post<{ id: number; dogid: number }>('/dogs', body, { quiet: true }),
  remove: (id: Id) => http.post<{ id: number; photos_removed: number; photos_note: string | null }>(`/dogs/${id}/delete`, { confirm: 'DELETE' }),
  exportCsv: (params: Params) => { const { page: _page, per_page: _perPage, ...filters } = params; return http.download('/dogs/export.csv', { params: filters }); },
};
export const dogKeys = { all: ['dogs'] as const, options: ['dogs', 'options'] as const,
  list: (key: string) => ['dogs', 'list', key] as const, one: (id: Id) => ['dogs', 'one', id] as const };

/**
 * Every status a dog can have: the word on its badge and the colour of the badge, the list row and the
 * colour key - each its own colour, chosen for what it means (owner, 3 Dec 2026): green, bookable; amber,
 * the vaccination date has passed (a warning - renewal is due); red, suspended (blocked from booking);
 * purple, the suspension field holds a value someone needs to look at; blue, a draft being set up (as a
 * space draft); grey, switched off - "Deactivated", the word and grey of a switched-off customer or admin.
 * A word keeps one colour on every screen (tests/list-row-flags.test.tsx).
 */
export const DOG_STATUS = {
  active: { label: 'Active', tone: 'success' },
  vaccination: { label: 'Vaccination expired', tone: 'warning' },
  suspended: { label: 'Suspended', tone: 'danger' },
  review: { label: 'Needs review', tone: 'violet' },
  draft: { label: 'Draft', tone: 'info' },
  inactive: { label: 'Deactivated', tone: 'neutral' },
} as const satisfies Record<DogState, StatusDef>;

/**
 * The word and colour of the status the API worked out for a dog (`state`). The screen only shows it:
 * the API decides the status, with the same SQL its Status filter and sort use.
 *
 * @param {Pick<Dog, 'state'>} d - The dog as the API sent it.
 * @returns {StatusDef} The status's word and colour; an unknown key reads as "Needs review".
 */
export const dogStatus = (d: Pick<Dog, 'state'>): StatusDef => DOG_STATUS[d.state] ?? DOG_STATUS.review;
