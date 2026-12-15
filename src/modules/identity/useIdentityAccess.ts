import { resetReadSharing } from '@/lib/http';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { identityApi, identityKeys } from './api';
import type { AccessState } from './api';

const lastRefresh = new WeakMap<QueryClient, { access: AccessState; open: boolean }>();
const personalQueries = new Set([
  'admins', 'bookings', 'chat', 'coupons', 'customers', 'dashboard-map-records', 'dashboard-filter-options',
  'dogs', 'finance', 'gift-cards', 'incidents', 'logs', 'options', 'provider-bookings', 'reviews', 'space-alerts', 'spaces',
]);
const CLOSED: AccessState = { status: 'closed', revealed: false, expires_in_seconds: 0, reveal_minutes: 30 };

/** How often the screen re-asks the server, so a window it slid forward is picked up. */
const RE_ASK_MS = 60_000;

/** Seconds as the clock on the bar reads them: 29:47, 0:09. */
export function countdownText(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * Whether this session may see real customer details, how long that lasts, and
 * how to end it early.
 *
 * The window belongs to the SERVER (30 minutes, moved forward every time real
 * details are read), so the screen never decides when it ends: it counts down
 * from the server's own number, re-asks every minute — which both shows a slid
 * window and keeps the count honest — and, the moment the count reaches zero,
 * asks once more and refreshes the page so the values mask themselves.
 */
export function useIdentityAccess() {
  const queryClient = useQueryClient();

  const state = useQuery({
    queryKey: identityKeys.access,
    queryFn: identityApi.state,
    staleTime: 30_000,
    refetchInterval: (query) => (query.state.data?.revealed ? RE_ASK_MS : false),
    refetchIntervalInBackground: false,
  });

  const current = state.data ?? CLOSED;

  /* The instant the window ends, from the last answer - not a ticking copy of it. */
  const deadlineRef = useRef(0);
  const answeredAt = state.dataUpdatedAt;
  useEffect(() => {
    deadlineRef.current = current.revealed ? answeredAt + current.expires_in_seconds * 1000 : 0;
  }, [answeredAt, current.revealed, current.expires_in_seconds]);

  const [secondsLeft, setSecondsLeft] = useState(() => (current.revealed ? current.expires_in_seconds : 0));

  /** Every screen that shows a person has to re-read once the window opens or closes. */
  const refreshEverything = useCallback(() => {
    const access = queryClient.getQueryData<AccessState>(identityKeys.access);
    const answered = queryClient.getQueryState(identityKeys.access)?.dataUpdatedAt ?? 0;
    const open = Boolean(access?.revealed && Date.now() < answered + access.expires_in_seconds * 1000);
    const previous = lastRefresh.get(queryClient);
    if (access && previous?.access === access && previous.open === open) return;
    if (access) lastRefresh.set(queryClient, { access, open });
    resetReadSharing();
    // Invalidation alone leaves the last visible names on screen until a successful response.
    const privateData = (key: readonly unknown[]) => personalQueries.has(String(key[0]));
    if (!open) void queryClient.resetQueries({ predicate: query => privateData(query.queryKey) });
    void queryClient.invalidateQueries({
      predicate: query => query.queryKey[0] !== identityKeys.access[0] && (open || !privateData(query.queryKey)),
    });
  }, [queryClient]);

  /* However the window ends - the clock running out, the server saying so on a
     later ask, or another tab closing it - the page must mask itself. */
  const revealed = current.revealed && Date.now() < answeredAt + current.expires_in_seconds * 1000;
  const wasRevealed = useRef(current.revealed);
  useEffect(() => {
    if (wasRevealed.current && !revealed) refreshEverything();
    wasRevealed.current = revealed;
  }, [revealed, refreshEverything]);

  const endedRef = useRef(false);
  useEffect(() => {
    if (!current.revealed) {
      setSecondsLeft(0);
      endedRef.current = false;
      return;
    }
    endedRef.current = false;
    const tick = () => {
      const left = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0 && !endedRef.current) {
        /* Time is up: ask the server (it may have been slid elsewhere) and let the
           answer decide. If it really has ended, the page masks itself. */
        endedRef.current = true;
        void state.refetch({ cancelRefetch: false });
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
    // `state.refetch` is stable for a query key; listing it would restart the clock each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.revealed, answeredAt, refreshEverything]);

  const close = useMutation({
    mutationFn: identityApi.close,
    onSuccess: (next) => {
      queryClient.setQueryData(identityKeys.access, next);
      refreshEverything();
    },
  });

  const onUnlocked = useCallback(
    (next: AccessState) => {
      queryClient.setQueryData(identityKeys.access, next);
      refreshEverything();
    },
    [queryClient, refreshEverything],
  );

  return {
    revealed,
    revealMinutes: current.reveal_minutes,
    /** Counts down every second; the server's window, not the screen's. */
    secondsLeft,
    countdown: countdownText(secondsLeft),
    /** The first answer has not arrived yet - show neither state as final. */
    loading: state.isLoading,
    onUnlocked,
    hide: () => close.mutate(),
    hiding: close.isPending,
  };
}
