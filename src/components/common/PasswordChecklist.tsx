import { Check, Circle, X } from 'lucide-react';
import { PASSWORD_RULES, passwordRuleMet } from '@/lib/passwordPolicy';
import type { PersonalWords } from '@/lib/passwordPolicy';
import styles from './PasswordChecklist.module.css';

/**
 * The rules for a new password, each one ticked as the typed password meets it, so a 16-character
 * password is not a guessing game. Nothing is marked until something is typed.
 *
 * @param {object} props - The component's props.
 * @param {string} props.value - The password typed so far.
 * @param {PersonalWords} [props.personal] - The account's own names and email address.
 * @returns {JSX.Element} The list.
 */
export function PasswordChecklist({ value, personal = [] }: { value: string; personal?: PersonalWords }) {
  return (
    <ul className={styles.list} aria-label="Rules for a new password">
      {PASSWORD_RULES.map((rule) => {
        const state = !value ? 'waiting' : passwordRuleMet(rule.key, value, personal) ? 'met' : 'unmet';
        const Icon = state === 'met' ? Check : state === 'unmet' ? X : Circle;
        return (
          <li key={rule.key} className={styles.item} data-rule={rule.key} data-state={state}>
            <Icon size={14} aria-hidden="true" />
            <span>
              {rule.label}
              {state === 'waiting' ? null : <span className="visually-hidden">{state === 'met' ? ' (met)' : ' (not met yet)'}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
