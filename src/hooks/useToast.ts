import { useSyncExternalStore } from 'react';

export type ToastTone = 'success' | 'danger' | 'warning' | 'info';

export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  message?: string;
  /** ms; 0 = stays until dismissed (used for errors the person must read). */
  duration: number;
}

type Listener = () => void;

const listeners = new Set<Listener>();
let toasts: readonly Toast[] = [];
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const automatic = new Map<number, number>();
const fallbackTimers = new Set<ReturnType<typeof setTimeout>>();
let manualVersion = 0;

function emit(): void {
  listeners.forEach((l) => l());
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  automatic.delete(id);
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function addToast(input: { tone: ToastTone; title: string; message?: string; duration?: number }, auto: boolean): number {
  if (!auto) {
    manualVersion += 1;
    for (const [id, at] of automatic) if (Date.now() - at < 5_000) dismissToast(id);
  }
  const id = nextId++;
  /* The app shows every toast for 10 s with a countdown bar (lib/toast-config.tsx). */
  const duration = input.duration ?? 10_000;
  const toast: Toast = { id, tone: input.tone, title: input.title, message: input.message, duration };
  /* Newest first, at most five on screen; the oldest quietly leaves. */
  toasts = [toast, ...toasts].slice(0, 5);
  if (auto) automatic.set(id, Date.now());
  emit();
  if (duration > 0) timers.set(id, setTimeout(() => dismissToast(id), duration));
  return id;
}

export function pushToast(input: { tone: ToastTone; title: string; message?: string; duration?: number }): number {
  return addToast(input, false);
}

/** Fallback for HTTP mutations. A screen's own feedback takes precedence. */
export function queueHttpToast(tone: 'success' | 'danger', message: string): void {
  const version = manualVersion;
  const timer = setTimeout(() => {
    fallbackTimers.delete(timer);
    if (manualVersion === version) addToast({ tone, title: message }, true);
  }, 600);
  fallbackTimers.add(timer);
}

export const toast = {
  success: (title: string, message?: string) => pushToast({ tone: 'success', title, message }),
  error: (title: string, message?: string) => pushToast({ tone: 'danger', title, message }),
  warning: (title: string, message?: string) => pushToast({ tone: 'warning', title, message }),
  info: (title: string, message?: string) => pushToast({ tone: 'info', title, message }),
  dismiss: dismissToast,
  /** Tests only. */
  _reset: () => {
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    fallbackTimers.forEach((timer) => clearTimeout(timer));
    fallbackTimers.clear();
    automatic.clear();
    manualVersion += 1;
    toasts = [];
    emit();
  },
};

export function useToasts(): readonly Toast[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => toasts,
    () => toasts,
  );
}
