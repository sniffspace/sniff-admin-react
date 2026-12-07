import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ChevronRight } from 'lucide-react';
import styles from './PageHead.module.css';

export interface Crumb {
  label: string;
  to?: string;
}

export interface PageHeadProps {
  title: string;
  subtitle?: ReactNode;
  crumbs?: Crumb[];
  /** Buttons at the right: "+ New space", "Export CSV"… */
  actions?: ReactNode;
  /** A badge or count beside the title. */
  aside?: ReactNode;
}

export function PageHead({ title, subtitle, crumbs, actions, aside }: PageHeadProps) {
  const showCrumbs = crumbs?.some((crumb) => crumb.to || crumb.label !== title);
  return (
    <header className={styles.head}>
      <div className={styles.text}>
        {crumbs && showCrumbs ? (
          <nav aria-label="Breadcrumb" className={styles.crumbs}>
            <ol>
              {crumbs.map((crumb, index) => (
                <li key={`${crumb.label}-${index}`}>
                  {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : <span aria-current={index === crumbs.length - 1 ? 'page' : undefined}>{crumb.label}</span>}
                  {index < crumbs.length - 1 ? <ChevronRight size={14} aria-hidden="true" /> : null}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{title}</h1>
          {aside}
        </div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
    </header>
  );
}
