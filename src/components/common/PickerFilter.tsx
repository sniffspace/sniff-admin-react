import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { http } from '@/lib/http';
import { upperFirst } from '@/lib/format';
import { optionsUrl, usePickerLabel } from './pickerOptions';
import type { OptionList, PickerSource } from './pickerOptions';
import styles from './PickerFilter.module.css';

/**
 * A searchable picker (select2), for a filter that used to be a bare "Guest ID" box (owner, 26 Nov 2026):
 * type a name, number, suburb - or an email or surname fragment or a mobile number - and choose. The
 * filter's value stays the record's id, so the server filters exactly as before.
 */
export function PickerFilter({ label, source, value, onChange, placeholder }: { label: string; source: PickerSource; value: string | undefined; onChange: (v: string | undefined) => void; placeholder?: string }) {
  const id = useId();
  const listId = `${id}-list`;
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const chosenLabel = usePickerLabel(source, value);

  /* Search after a short pause, never on every key. */
  useEffect(() => {
    const t = setTimeout(() => setQuery(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  /* A click outside closes the list. */
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const results = useQuery({
    queryKey: ['picker', source, query],
    queryFn: ({ signal }) => http.get<OptionList>(optionsUrl(source, { search: query }), { signal }),
    enabled: open && query.length > 0,
    staleTime: 60_000,
    meta: { silent: true },
  });
  const typedId = /^\d{1,10}$/.test(text.trim()) ? text.trim() : null;
  const waiting = query !== text.trim();
  const rows = !waiting && Array.isArray(results.data?.rows) ? results.data.rows : [];
  const choices: { key: string; id: string; label: string; detail?: string }[] = [
    ...rows.map((o) => ({ key: `o${o.id}`, id: String(o.id), label: o.label, detail: [`#${o.id}`, o.detail].filter(Boolean).join(' · ') })),
    ...(typedId && !rows.some((o) => String(o.id) === typedId) ? [{ key: 'typed', id: typedId, label: `Use ID ${typedId}`, detail: 'Filter by this number' }] : []),
  ];

  const choose = (choiceId: string) => {
    onChange(choiceId);
    setText('');
    setOpen(false);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(choices.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && open && choices[active]) {
      e.preventDefault();
      choose(choices[active].id);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && text.trim().length > 0;
  return (
    <div className={styles.control} ref={wrapRef}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.box}>
        <Search size={15} aria-hidden="true" className={styles.icon} />
        <input
          id={id}
          className={`${styles.input} ${value ? styles.inputChosen : ''}`}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && choices[active] ? `${listId}-${choices[active].key}` : undefined}
          autoComplete="off"
          maxLength={100}
          placeholder={value ? chosenLabel : placeholder ?? (source === 'spaces' ? 'Name, suburb or number' : 'Name, email, mobile or ID')}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
        />
        {value ? (
          <button type="button" className={styles.clear} onClick={() => onChange(undefined)} aria-label={`Clear ${label}`}>
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {showList ? (
        <ul id={listId} role="listbox" aria-label={label} className={styles.list}>
          {(waiting || results.isFetching) && !rows.length ? <li className={styles.state}>Searching…</li> : null}
          {results.isError && !waiting ? <li className={styles.state} role="alert">Options could not be loaded. <button type="button" onClick={() => void results.refetch()}>Try again</button></li> : null}
          {!waiting && !results.isError && !results.isFetching && query && !choices.length ? <li className={styles.state}>No match. Try a name, number or suburb.</li> : null}
          {results.data?.notice ? <li className={styles.state}>{results.data.notice}</li> : null}
          {choices.map((c, i) => (
            <li
              key={c.key}
              id={`${listId}-${c.key}`}
              role="option"
              aria-selected={i === active}
              className={`${styles.option} ${i === active ? styles.optionActive : ''}`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(c.id);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className={styles.optionLabel}>{upperFirst(c.label)}</span>
              {c.detail ? <span className={styles.optionDetail}>{c.detail}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
