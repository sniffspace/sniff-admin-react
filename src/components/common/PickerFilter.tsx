import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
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
export function PickerFilter({ label, source, value, onChange, placeholder, error, required }: {
  label: string; source: PickerSource; value: string | undefined; onChange: (v: string | undefined) => void; placeholder?: string;
  /** In a form: the message under the picker (a missing or refused choice), announced and tied to the box. */
  error?: string;
  /** In a form: marks the picker as required (the asterisk every required field shows). */
  required?: boolean;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const showList = open && text.trim().length > 0;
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
      if (!wrapRef.current?.contains(e.target as Node) && !listRef.current?.contains(e.target as Node)) setOpen(false);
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

  useLayoutEffect(() => {
    if (!showList || !inputRef.current) return;
    const rect = inputRef.current.getBoundingClientRect();
    const margin = 8;
    const gap = 4;
    const below = window.innerHeight - rect.bottom - margin - gap;
    const above = rect.top - margin - gap;
    // Include options below the scroll edge when the loading message gives way to a long list.
    const options = listRef.current?.querySelector('[role="listbox"]');
    const height = (listRef.current?.scrollHeight ?? 0) + (options ? options.scrollHeight - options.clientHeight : 0);
    const flip = below < Math.min(height, 280) && above > below;
    setPosition({
      left: Math.max(margin, Math.min(rect.left, window.innerWidth - rect.width - margin)),
      width: rect.width,
      maxHeight: Math.max(0, Math.min(280, flip ? above : below)),
      ...(flip ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }),
    });
    const dismissOnMove = (event: Event) => {
      if (event.target instanceof Node && listRef.current?.contains(event.target)) return;
      const now = inputRef.current?.getBoundingClientRect();
      if (event.type === 'resize' || now?.top !== rect.top || now?.left !== rect.left) setOpen(false);
    };
    window.addEventListener('scroll', dismissOnMove, true);
    window.addEventListener('resize', dismissOnMove);
    return () => {
      window.removeEventListener('scroll', dismissOnMove, true);
      window.removeEventListener('resize', dismissOnMove);
    };
  }, [showList, results.data, results.isFetching, results.isError, waiting, choices.length]);

  useLayoutEffect(() => {
    // Keyboard focus stays in the search field, so the browser cannot scroll the active option for us.
    if (showList) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [active, showList, choices.length]);

  return (
    <div className={styles.control} ref={wrapRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget) && !listRef.current?.contains(event.relatedTarget)) setOpen(false);
    }}>
      <label htmlFor={id}>
        {label}
        {required ? <span className={styles.required} aria-hidden="true"> *</span> : null}
      </label>
      <div className={styles.box}>
        <Search size={15} aria-hidden="true" className={styles.icon} />
        <input
          ref={inputRef}
          id={id}
          className={`${styles.input} ${value ? styles.inputChosen : ''}`}
          role="combobox"
          aria-expanded={showList}
          // Named only while the list is in the page: a reference to a missing id is an HTML error.
          aria-controls={showList ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={showList && choices[active] ? `${listId}-${choices[active].key}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          aria-required={required || undefined}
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
          <button type="button" className={styles.clear} onClick={() => { onChange(undefined); inputRef.current?.focus(); }} aria-label={`Clear ${label}`}>
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {error ? <p id={errorId} className={styles.error} role="alert">{error}</p> : null}
      {showList ? createPortal(
        <div ref={listRef} className={styles.list} style={position}>
          {(waiting || results.isFetching) && !rows.length ? <p className={styles.state} role="status">Searching…</p> : null}
          {results.isError && !waiting ? (
            <div className={styles.state} role="alert">
              Options could not be loaded. <button type="button" onClick={() => {
                inputRef.current?.focus({ preventScroll: true });
                void results.refetch();
              }}>Try again</button>
            </div>
          ) : null}
          {!waiting && !results.isError && !results.isFetching && query && !choices.length ? <p className={styles.state} role="status">No match. Try a name, number or suburb.</p> : null}
          {!waiting && results.data?.notice ? <p className={styles.state} role="status">{results.data.notice}</p> : null}
          <div id={listId} role="listbox" aria-label={label}>
            {choices.map((c, i) => (
              <button
                key={c.key}
                type="button"
                tabIndex={-1}
                id={`${listId}-${c.key}`}
                role="option"
                aria-selected={i === active}
                className={`${styles.option} ${i === active ? styles.optionActive : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(c.id)}
                onMouseMove={() => setActive(i)}
              >
                <span className={styles.optionLabel}>{upperFirst(c.label)}</span>
                {c.detail ? <span className={styles.optionDetail}>{c.detail}</span> : null}
              </button>
            ))}
          </div>
        </div>, document.body,
      ) : null}
    </div>
  );
}
