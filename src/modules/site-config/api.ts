import { http } from '@/lib/http';

export interface SiteSetting {
  key: string;
  label: string;
  group: string;
  help: string;
  kind: 'text' | 'textarea' | 'url' | 'tel' | 'email' | 'abn' | 'integer';
  required: boolean;
  max_length: number;
  domains?: string[];
  min?: number;
  max?: number;
  locked_reason?: string;
  value: string | null;
  revision: string;
}

export interface SiteSettings {
  rows: SiteSetting[];
  groups: string[];
  total: number;
  available: number;
}

export const settingsKey = ['site-config'] as const;
export const siteConfigApi = {
  read: (signal: AbortSignal, search = '', category = '') => http.get<SiteSettings>('/site-config', {
    signal, params: { search: search || undefined, category: category || undefined },
  }),
  update: (setting: SiteSetting, value: string) => http.put<{ setting: SiteSetting; related?: SiteSetting }>(
    `/site-config/${encodeURIComponent(setting.key)}`, { value, revision: setting.revision },
  ),
};

/**
 * Checks public values before submission using the constraints returned for the selected setting.
 * @param setting - The server's field description and original value.
 * @param value - The trimmed draft.
 * @returns The inline validation message, or an empty string for an acceptable draft.
 */
export function validateSetting(setting: SiteSetting, value: string): string {
  if (!value) {
    if (setting.value === null) return 'Please enter a replacement value.';
    return setting.required ? `Please enter the ${setting.label.toLowerCase()}.` : '';
  }
  if (value.length > setting.max_length) return `Use no more than ${setting.max_length} characters.`;
  const privateText = /(?:api[_-]?key|password|secret|token|signature|credential)\s*[:=]|\bbearer\s+\S+|-----BEGIN .*PRIVATE KEY-----/i;
  const text = setting.kind === 'textarea' ? value.replace(/[\r\n]/g, '') : value;
  if (/[<>\p{Cc}]/u.test(text) || privateText.test(value)) return 'Use plain text without markup or private details.';
  if (setting.kind === 'integer' && setting.min !== undefined && setting.max !== undefined
    && (!/^[1-9]\d*$/.test(value) || Number(value) < setting.min || Number(value) > setting.max)) {
    return `Enter a whole number from ${setting.min} to ${setting.max}.`;
  }
  if (setting.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address.';
  if (setting.kind === 'tel' && !/^0[0-9]{9}$/.test(value)) return 'Enter 10 digits starting with zero.';
  if (setting.kind === 'abn' && !/^\d{2} ?\d{3} ?\d{3} ?\d{3}$/.test(value)) return 'Enter an 11-digit ABN.';
  if (setting.kind === 'url') {
    const message = `Enter a public link to ${setting.domains?.join(' or ') || setting.label}.`;
    try {
      const url = new URL(value);
      if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value) || url.username || url.password || url.port
        || !setting.domains?.some(host => url.hostname === host || url.hostname.endsWith('.' + host))
        || privateText.test(decodeURIComponent(value))) return message;
    } catch {
      return message;
    }
  }
  return '';
}
