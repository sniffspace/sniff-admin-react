import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { inputClassName } from '@/components/ui';
import styles from './PickerFilter.module.css';

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  onEscape?: () => void;
  maxLength?: number;
}

/** The list search box: debounced by the table hook, clearable, labelled for screen readers. */
export function SearchInput({ value, onChange, placeholder = 'Search…', label = 'Search', onEscape, maxLength = 100 }: SearchInputProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.searchBox}>
      <Search size={16} aria-hidden="true" className={styles.icon} />
      <input
        ref={input}
        type="search"
        onKeyDown={onEscape ? event => { if (event.key === 'Escape') { event.preventDefault(); onEscape(); } } : undefined}
        maxLength={maxLength}
        className={inputClassName}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
      />
      <span className={styles.shortHint} aria-hidden="true">{label}</span>
      {value ? (
        <button
          type="button"
          onClick={() => { onChange(''); input.current?.focus(); }}
          aria-label="Clear search"
          className={styles.clear}
        >
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
