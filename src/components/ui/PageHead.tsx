import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { moduleForPath } from '@/data/modules';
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

/**
 * The heading of a page: the trail, the title with anything beside it, a short description and the page's buttons.
 * The description sits in the title row, so on a wide screen it shares the title's line and the list below starts higher.
 * A title that only repeats the name in the top bar is kept for screen readers and not drawn, and neither is its
 * description (client request, 22 Dec 2026). A screen below its module's list (a record, a form) starts with Back.
 *
 * @param {PageHeadProps} props - The title and the optional trail, description, badge and buttons.
 * @returns {JSX.Element} The page's header.
 */
export function PageHead({ title, subtitle, crumbs, actions, aside }: PageHeadProps) {
  const showCrumbs = crumbs?.some((crumb) => crumb.to || crumb.label !== title);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const module = moduleForPath(pathname);
  /* The top bar shows the module's name on every screen, so a list's own title would say it twice. */
  const repeated = module?.label === title;
  const deeper = Boolean(module && (pathname.toLowerCase().replace(/\/+$/, '') || '/') !== module.path);
  const parent = [...(crumbs ?? [])].reverse().find((crumb) => crumb.to)?.to ?? module?.path ?? '/';
  const goBack = () => {
    /* Back to the screen the admin came from; a screen opened directly (a pasted link) goes up to its record or list. */
    const steps = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (steps > 0) void navigate(-1);
    else void navigate(parent);
  };
  /* The Back button leads the page title, so the breadcrumb above starts at the page edge (owner, 22 Dec 2026);
     where the title is not drawn it leads the breadcrumb, the only line there is. */
  const back = deeper ? (
    <button type="button" className={styles.back} onClick={goBack} aria-label="Back" title="Back">
      <ArrowLeft size={16} strokeWidth={2.5} aria-hidden="true" />
    </button>
  ) : null;
  return (
    <header className={styles.head}>
      <div className={repeated ? `${styles.text} ${styles.textInline}` : styles.text}>
        {(repeated && back) || (crumbs && showCrumbs) ? (
          <div className={styles.trail}>
            {repeated ? back : null}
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
          </div>
        ) : null}
        <div className={styles.titleRow}>
          {repeated ? null : back}
          <div className={repeated && !aside ? styles.titleOnlyHidden : styles.titleMain}>
            <h1 className={repeated ? 'visually-hidden' : styles.title}>{title}</h1>
            {aside}
          </div>
          {subtitle ? <p className={repeated ? 'visually-hidden' : styles.subtitle}>{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </header>
  );
}
