import { Link } from 'react-router';

import type { LogAbout } from './api';
import styles from './Logs.module.css';

/**
 * What a log entry is about, as Node worded it: the kind of record, its name, and a link when
 * the record is proven. Never a blank or a dash - an entry about no record says so.
 *
 * @param {object} props - The cell's inputs.
 * @param {LogAbout} [props.about] - The subject Node worked out; absent from an older API.
 * @param {string} [props.fallback] - The stored space name, shown when the subject is absent.
 * @returns {JSX.Element} The cell.
 */
export function AboutCell({ about, fallback }: { about?: LogAbout; fallback?: string }) {
  if (!about) return <span className={styles.about}>{fallback || 'General'}</span>;
  return (
    <span className={styles.about} title={about.hint}>
      {/* The kind sits beside the name, not above it, so a row is never more than two lines tall. */}
      <span className={styles.aboutLine}>
        {about.kind_label ? <small className={styles.aboutKind} data-kind={about.kind}>{about.kind_label}</small> : null}
        {about.href ? (
          <Link to={about.href} className={styles.link}>{about.label}</Link>
        ) : (
          <span className={about.kind === 'none' ? styles.aboutNone : styles.aboutPlain}>{about.label}</span>
        )}
      </span>
      {about.detail ? <small>at {about.detail}</small> : null}
    </span>
  );
}
