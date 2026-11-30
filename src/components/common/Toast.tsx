import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';
import { toast as toastApi, useToasts } from '@/hooks/useToast';
import type { Toast as ToastItem, ToastTone } from '@/hooks/useToast';
import styles from './Toast.module.css';

const ICON: Record<ToastTone, React.ReactNode> = {
  success: <CheckCircle2 size={20} aria-hidden="true" />,
  danger: <XCircle size={20} aria-hidden="true" />,
  warning: <TriangleAlert size={20} aria-hidden="true" />,
  info: <Info size={20} aria-hidden="true" />,
};

function ToastCard({ item }: { item: ToastItem }) {
  /* The countdown bar is CSS; hovering pauses it AND the dismissal (the timer
     is restarted with the remaining time when the pointer leaves). */
  const [paused, setPaused] = useState(false);
  const remaining = useRef(item.duration);
  const since = useRef(Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (item.duration <= 0) return;
    const arm = () => {
      since.current = Date.now();
      timer.current = setTimeout(() => toastApi.dismiss(item.id), remaining.current);
    };
    if (paused) {
      clearTimeout(timer.current);
      remaining.current = Math.max(0, remaining.current - (Date.now() - since.current));
    } else arm();
    return () => clearTimeout(timer.current);
  }, [paused, item.id, item.duration]);

  return (
    <div
      className={`${styles.toast} ${styles[item.tone] ?? ''}`}
      role={item.tone === 'danger' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className={styles.icon}>{ICON[item.tone]}</span>
      <div className={styles.text}>
        <p className={styles.title}>{item.title}</p>
        {item.message ? <p className={styles.message}>{item.message}</p> : null}
      </div>
      <button type="button" className={styles.close} onClick={() => toastApi.dismiss(item.id)} aria-label="Dismiss">
        <X size={16} aria-hidden="true" />
      </button>
      {item.duration > 0 ? (
        <span
          className={styles.progress}
          style={{ animationDuration: `${item.duration}ms`, animationPlayState: paused ? 'paused' : 'running' }}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}

/** Mounted once in the shell; renders whatever the toast store holds. */
export function ToastViewport() {
  const toasts = useToasts();
  if (toasts.length === 0) return null;
  return (
    <div className={styles.viewport} aria-live="polite" aria-relevant="additions">
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
