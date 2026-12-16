import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from '@/hooks/useToast';
import { messageOf } from '@/lib/http';
import { identityApi, isCodeRequired } from './api';
import type { AccessState, CodeRequired } from './api';
import { IdentityAccessDialog } from './IdentityAccessDialog';

/**
 * Asks for the access code from any button. The server is asked first, so the popup
 * appears only when a code really is needed.
 *
 * @param onUnlocked - Called with the open window: `useIdentityAccess().onUnlocked`.
 * @returns `ask`, which can carry on with what was pressed once the window is open, whether
 *   the server is being asked, and the popup to render.
 */
export function useAccessCode(onUnlocked: (state: AccessState) => void) {
  const [challenge, setChallenge] = useState<CodeRequired | null>(null);
  const next = useRef<(() => void) | undefined>(undefined);
  const unlocked = (state: AccessState) => {
    onUnlocked(state);
    next.current?.();
    next.current = undefined;
  };

  const start = useMutation({
    mutationFn: identityApi.start,
    onSuccess: (result) => {
      if (isCodeRequired(result)) {
        setChallenge(result);
        return;
      }
      /* Already open for this session - nothing was sent, exactly as the old admin behaves. */
      unlocked(result);
      toast.success('Real details are shown', `For the next ${result.reveal_minutes} minutes - in lists and filters too.`);
    },
    onError: (error) => toast.error('Could not ask for your code', messageOf(error)),
  });

  return {
    ask: (then?: () => void) => {
      next.current = then;
      start.mutate();
    },
    asking: start.isPending,
    dialog: <IdentityAccessDialog challenge={challenge} onClose={() => setChallenge(null)} onUnlocked={unlocked} />,
  };
}
