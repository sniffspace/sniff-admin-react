import { http } from '@/lib/http';

/** How much of the admin's own sign-in details this session may see (the access code). */
export type ProfileIdentity = 'ok' | 'masked' | 'unavailable' | 'missing' | 'unreadable';

export interface Profile {
  id: number;
  firstname: string;
  /** The real surname after the access code, the masked copy before it, null when it cannot be read. */
  lastname: string | null;
  /** Shown, never edited here: it is the sign-in address. */
  email: string;
  username: string;
  phone: string;
  mobile: string | null;
  fax: string;
  address: string;
  suburb: string;
  state: string;
  country_id: number;
  postcode: string;
  identity: ProfileIdentity;
}

/** The longest each field may be: the page's own rule, or the database column when that is smaller. */
export interface ProfileLimits {
  firstname: number;
  lastname: number;
  username: number;
  phone: number;
  fax: number;
  address: number;
  suburb: number;
  state: number;
  postcode: number;
  password: number;
}

export interface ProfileData {
  profile: Profile;
  countries: { id: number; name: string }[];
  limits: ProfileLimits;
  identity_revealed: boolean;
  notice: string | null;
}

export interface ProfileSave {
  firstname: string;
  username: string;
  phone: string;
  fax: string;
  address: string;
  suburb: string;
  state: string;
  country_id: number;
  postcode: string;
  /* only once the access code has been entered */
  lastname?: string;
  mobile?: string;
  password?: string;
  confirm_password?: string;
}

export type ProfileField = keyof ProfileSave;

export const profileKeys = {
  me: ['profile', 'me'] as const,
};

export const profileApi = {
  get: (signal?: AbortSignal) => http.get<ProfileData>('/profile', { signal }),
  save: (body: ProfileSave) => http.put<{ changed: string[] }>('/profile', body),
};
