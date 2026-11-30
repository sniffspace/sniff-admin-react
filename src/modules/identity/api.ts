import { http } from '@/lib/http';

/**
 * The access code that unlocks a customer's real email, mobile, surname and bank
 * details — the old admin's own gate. Until it is entered every screen shows the
 * masked copies the database already holds. The code goes to the signed-in
 * admin's OWN address, never to the customer.
 */
export interface AccessState {
  status: 'open' | 'closed' | 'code_required';
  revealed: boolean;
  expires_in_seconds: number;
  reveal_minutes: number;
}

export interface CodeRequired {
  status: 'code_required';
  revealed: false;
  challenge_id: string;
  masked_email: string;
  expires_in_seconds: number;
  resend_after_seconds: number;
  /** False when sending is switched off on this server: the code exists, no email left. */
  sent: boolean;
}

export type StartResult = AccessState | CodeRequired;

export const isCodeRequired = (result: StartResult): result is CodeRequired => result.status === 'code_required';

export const identityKeys = {
  access: ['identity-access'] as const,
};

export const identityApi = {
  state: () => http.get<AccessState>('/identity-access'),
  /* quiet: the popup and the bar carry their own words; a second generic toast would only repeat them. */
  start: () => http.post<StartResult>('/identity-access/start', undefined, { quiet: true }),
  verify: (challengeId: string, code: string) => http.post<AccessState>('/identity-access/verify', { challenge_id: challengeId, code }, { quiet: true }),
  resend: (challengeId: string) => http.post<CodeRequired>('/identity-access/resend', { challenge_id: challengeId }, { quiet: true }),
  close: () => http.post<AccessState>('/identity-access/close', undefined, { quiet: true }),
};
