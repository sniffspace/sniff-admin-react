import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { ShieldAlert, SearchX, TriangleAlert } from 'lucide-react';
import styles from './RouteStatus.module.css';

function Status({
  icon,
  title,
  message,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={styles.wrap} role="alert" aria-live="polite">
      <div className={styles.icon} aria-hidden="true">
        {icon}
      </div>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.message}>{message}</p>
      {action ? <div className={styles.action}>{action}</div> : null}
    </section>
  );
}

export function NotFound() {
  return (
    <Status
      icon={<SearchX size={40} />}
      title="Page not found"
      message="The page you asked for does not exist, or its address has changed."
      action={<Link to="/">Back to the dashboard</Link>}
    />
  );
}

export function Forbidden({ back }: { back?: { path: string; label: string } }) {
  return (
    <Status
      icon={<ShieldAlert size={40} />}
      title="You do not have access to this screen"
      message="Your role does not include this permission. Ask an administrator if you need it."
      action={back && back.path !== '/' ? <Link to={back.path}>Go to {back.label}</Link> : <Link to="/">Back to the dashboard</Link>}
    />
  );
}

/** The router's error boundary: a thrown Response, or an unexpected error inside a screen. */
export default function RouteError() {
  const error = useRouteError();
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) return <NotFound />;
    if (error.status === 403) return <Forbidden />;
  }
  if (import.meta.env.DEV) console.error(error);
  return (
    <Status
      icon={<TriangleAlert size={40} />}
      title="Something went wrong on this screen"
      message="The problem has been noted. Try again, or go back to the dashboard."
      action={
        <>
          <button type="button" onClick={() => window.location.reload()}>
            Try again
          </button>
          <Link to="/">Back to the dashboard</Link>
        </>
      }
    />
  );
}
