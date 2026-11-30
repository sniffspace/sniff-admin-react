import { Search, X } from 'lucide-react';
import { inputClassName } from '@/components/ui';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
}

/** The list search box: debounced by the table hook, clearable, labelled for screen readers. */
export function SearchInput({ value, onChange, placeholder = 'Search…', label = 'Search' }: SearchInputProps) {
  return (
    <div style={{ position: 'relative', minWidth: 0, flex: '1 1 240px', width: '100%' }}>
      <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--color-text-placeholder)' }} />
      <input
        type="search"
        maxLength={100}
        className={inputClassName}
        style={{ paddingLeft: 36, paddingRight: value ? 36 : undefined }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 0, background: 'none', color: 'var(--color-text-muted)', padding: 4, display: 'inline-grid', placeItems: 'center' }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
