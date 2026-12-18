import type { AppPageChange } from './api';
import { cleanHtml } from './richHtml';
import styles from './ChangeList.module.css';

/** What happened to an entry of a list, said after its name. */
const CHANGE_WORD = { added: 'added', removed: 'removed', moved: 'moved' } as const;

/**
 * Shows one side of a change: words, a picture, or a section's switch.
 *
 * @param props - The change and which side of it to show.
 * @returns The value as visitors see it.
 */
function ChangeValue({ change, side }: { change: AppPageChange; side: 'from' | 'to' }) {
  const value = change[side];
  // An entry that was added has nothing before it; one that was removed has nothing after.
  if ((change.change === 'added' && side === 'from') || (change.change === 'removed' && side === 'to')) return <p className={styles.none}>{side === 'from' ? '(not there)' : '(removed)'}</p>;
  if (change.kind === 'switch') return <p>{value ? 'Shown' : 'Hidden'}</p>;
  if (change.kind === 'picture') {
    const url = side === 'from' ? change.from_url : change.to_url;
    return url ? <img src={url} alt={`${change.label}, ${side === 'from' ? 'shown now' : 'after publishing'}`} loading="lazy" /> : <p>{String(value)}</p>;
  }
  if (value === '') return <p className={styles.none}>(empty)</p>;
  // The server stores only cleaned HTML; it is cleaned again before the browser draws it, so nothing in it can run.
  if (change.format === 'html') return <div className={styles.rich} dangerouslySetInnerHTML={{ __html: cleanHtml(String(value)) }} />;
  return <p>{String(value)}</p>;
}

/**
 * Lists what publishing the draft changes on the page, old over new, in page order.
 *
 * @param props - The changes the API listed.
 * @returns The list for the side panel.
 */
export function ChangeList({ changes }: { changes: AppPageChange[] }) {
  return <ol className={styles.changes}>{changes.map((change, index) => <li key={`${change.path}:${index}`}>
    <strong>{change.label}{change.change && change.change !== 'changed' ? ` (${CHANGE_WORD[change.change]})` : ''}</strong>
    <small>{[change.section, change.group].filter(Boolean).join(' › ')}</small>
    <dl>
      <div data-side="from"><dt>Now</dt><dd><ChangeValue change={change} side="from" /></dd></div>
      <div data-side="to"><dt>New</dt><dd><ChangeValue change={change} side="to" /></dd></div>
    </dl>
  </li>)}</ol>;
}
