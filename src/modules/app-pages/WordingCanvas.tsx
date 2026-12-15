import { useState } from 'react';
import { Pencil, Search } from 'lucide-react';
import type { AppPage } from './api';
import type { Device, Problems, Selection, Values } from './pageParts';
import styles from './WordingCanvas.module.css';

interface Props {
  page: AppPage;
  values: Values;
  problems: Problems;
  compare?: Values;
  device?: Device;
  onSelect?: (part: Selection) => void;
}

/**
 * Finds and previews the original labels without starting a checkout, search or incident report.
 * @param props - The selected page, wording, optional comparison and editor callback.
 * @returns A searchable list of independent wording controls.
 */
export function WordingCanvas({ page, values, problems, compare, onSelect, device }: Props) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const needle = query.trim().toLocaleLowerCase();
  const rows = (page.page_fields ?? []).filter(field =>
    !needle || (field.label + ' ' + String(values[field.path] ?? '')).toLocaleLowerCase().includes(needle));
  return <section className={styles.words} data-device={device} aria-label={page.name + ' wording'}>
    <h2>{page.name}</h2>
    <p>{onSelect ? 'Select a label or message to edit it. ' : ''}The form, actions and live data stay unchanged.</p>
    <label className={styles.search}><Search aria-hidden="true" size={17}/>
      <input type="search" aria-label="Find wording" placeholder="Find a label or message" maxLength={160} value={query}
        onChange={event => { setLimit(40); setQuery(event.target.value); }} /></label>
    <p role="status">{rows.length ? rows.length + (rows.length === 1 ? ' result' : ' results') : 'No matching wording. Try another search.'}</p>
    <ul>{rows.slice(0, limit).map(field => {
      const { path, label } = field;
      const changed = compare && compare[path] !== values[path];
      const description = <><strong>{label}</strong><span>{String(values[path] ?? '')}</span>
        {changed && <small>Previously shown as {String(compare[path] ?? '')}</small>}
        {problems[path] && <small>{problems[path]}</small>}</>;
      return <li key={path} data-changed={changed || undefined} data-invalid={Boolean(problems[path]) || undefined}>
        {onSelect ? <button type="button" aria-haspopup="dialog" onClick={() => onSelect({ kind:'field', section:'', path })}>
          {description}<Pencil size={16} aria-hidden="true"/>
        </button> : <div>{description}</div>}
      </li>;
    })}</ul>
    {rows.length > limit && <button className={styles.more} type="button" onClick={() => setLimit(limit + 40)}>Show more wording</button>}
  </section>;
}
