import { useQuery } from '@tanstack/react-query';
import { http } from '@/lib/http';

/* The list pickers' API (/api/options/...), kept apart from the component so fast refresh keeps working. */
export type PickerSource = 'customers' | 'spaces' | 'hosts';
export interface PickerOption {
  id: number;
  label: string;
  detail?: string;
}
export interface OptionList {
  rows: PickerOption[];
  total: number;
  notice?: string | null;
}

export const optionsUrl = (source: PickerSource, params: Record<string, string>) => `/options/${source}?${new URLSearchParams(params).toString()}`;

/**
 * The name of a chosen record (a customer, a space) for its filter chip and box - asked once by its id,
 * so a filter opened from a link still reads "Big Yard", not "565". Masked like every list.
 */
export function usePickerLabel(source: PickerSource | undefined, value: string | undefined) {
  const query = useQuery({
    queryKey: ['picker-label', source, value],
    queryFn: ({ signal }) => http.get<OptionList>(optionsUrl(source as PickerSource, { ids: String(value) }), { signal }),
    enabled: Boolean(source && value && /^\d+$/.test(value)),
    staleTime: 10 * 60_000,
    meta: { silent: true },
  });
  /* An answer without rows (an older server, a failed lookup) must never take the page down: show the id. */
  const found = Array.isArray(query.data?.rows) ? query.data.rows.find((o) => String(o.id) === String(value)) : undefined;
  return found ? found.label : value ? `#${value}` : '';
}
