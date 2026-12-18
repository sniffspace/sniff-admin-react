import { useRef, useState, type ReactNode } from 'react';
import { ChevronsDownUp, ChevronsUpDown, FileImage, Search, Type, X } from 'lucide-react';
import type { ContentChoice } from './blockChoices';
import styles from './Layers.module.css';

interface Props {
  collapse: () => void;
  expand: () => void;
  choices: () => ContentChoice[];
  children: ReactNode;
}

/**
 * Finds a field without expanding every section or leaving the current draft.
 *
 * @param props - Tree controls, unfiltered contents and a lazy list of editable parts.
 * @returns The layer tree, or matching controls while a search is active.
 */
export function LayerTreeHeader({ collapse, expand, choices, children }: Props) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(30);
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim().toLocaleLowerCase();
  const matches = term ? choices().filter(({ context, value }) =>
    (context + ' ' + value).toLocaleLowerCase().includes(term)) : [];
  const clear = () => { setQuery(''); input.current?.focus(); };
  return <>
    <div className={styles.head}>
      <label className={styles.find}>
        <Search size={16} aria-hidden="true" />
        <input ref={input} type="search" maxLength={160} placeholder="Find content" aria-label="Find content" value={query}
          onChange={event => { setQuery(event.target.value); setLimit(30); }}
          onKeyDown={event => {
            if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); clear(); }
            if (event.key === 'Enter' && matches.length === 1) matches[0]?.open();
          }} />
      </label>
      {query ? <button type="button" aria-label="Clear search" onClick={clear}><X size={17} aria-hidden="true" /></button> :
        <div className={styles.headTools} role="group" aria-label="Layer display">
          <button type="button" aria-label="Collapse all layers" title="Collapse all" onClick={collapse}>
            <ChevronsDownUp size={17} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Expand all layers" title="Expand all" onClick={expand}>
            <ChevronsUpDown size={17} aria-hidden="true" />
          </button>
        </div>}
    </div>
    {term ? <>
      <p role="status" className={styles.matchCount}>{matches.length
        ? matches.length + (matches.length === 1 ? ' match' : ' matches')
        : 'No matches. Try a field name or a few words from the page.'}</p>
      <ul className={styles.matches} aria-label="Matching content">
        {matches.slice(0, limit).map(item => <li key={item.key}>
          <button type="button" aria-haspopup="dialog" onClick={item.open}>
            {item.picture ? <FileImage size={17} aria-hidden="true" /> : <Type size={17} aria-hidden="true" />}
            <span><small>{item.context}</small><strong>{item.value.slice(0, 110)}</strong></span>
          </button>
        </li>)}
      </ul>
      {matches.length > limit && <button type="button" className={styles.moreMatches} onClick={() => setLimit(limit + 30)}>Show more matches</button>}
    </> : children}
  </>;
}
