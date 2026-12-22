import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PasswordChecklist } from '@/components/common/PasswordChecklist';
import { PASSWORD_HINT, PASSWORD_MAX, PASSWORD_MESSAGES, PASSWORD_MIN, PASSWORD_RULES, passwordProblem } from '@/lib/passwordPolicy';

/* The rule for a NEW admin password (owner, 22 Dec 2026). The cases are the server's own
   (node-admin tests/password-policy.cases.json), so the screen and the server answer in the same words. */
interface SharedCase { password: string; personal: (string | null)[]; problem: keyof typeof PASSWORD_MESSAGES | null; why: string }
const shared = JSON.parse(readFileSync(join(process.cwd(), '../node-admin/tests/password-policy.cases.json'), 'utf8')) as { messages: Record<string, string>; cases: SharedCase[] };

/** 16 characters of every kind with no repeat and no run; eight of them make the longest password allowed. */
const BLOCK = 'Kq7!Zm2#Xw9$Rt4%';

describe('The new password rule', () => {
  it('answers each shared case with the server’s own words', () => {
    expect(PASSWORD_MESSAGES).toEqual(shared.messages);
    expect(shared.cases.length).toBeGreaterThan(20);
    for (const c of shared.cases) {
      expect(passwordProblem(c.password, c.personal), `${JSON.stringify(c.password)}: ${c.why}`).toBe(c.problem ? shared.messages[c.problem] : null);
    }
  });

  it('counts length to the character: 15 refused, 16 and 128 accepted, 129 refused', () => {
    expect([PASSWORD_MIN, PASSWORD_MAX]).toEqual([16, 128]);
    expect(passwordProblem(BLOCK.slice(0, 15))).toBe(shared.messages.short);
    expect(passwordProblem(BLOCK)).toBeNull();
    expect(passwordProblem(BLOCK.repeat(8))).toBeNull();
    expect(passwordProblem(`${BLOCK.repeat(8)}A`)).toBe(shared.messages.long);
  });

  it('the hint under the field names the length and the kinds of character', () => {
    expect(PASSWORD_HINT).toBe('Use 16 to 128 characters with an uppercase letter, a lowercase letter, a digit and a special character. No spaces.');
  });
});

describe('The password rules list', () => {
  /**
   * The state of each rule as the list shows it.
   *
   * @returns {string[]} One "rule: state" line per rule.
   */
  const states = () => within(screen.getByRole('list', { name: 'Rules for a new password' })).getAllByRole('listitem').map((li) => `${li.getAttribute('data-rule')}: ${li.getAttribute('data-state')}`);

  it('lists every rule and marks nothing before anything is typed', () => {
    render(<PasswordChecklist value="" />);
    expect(states()).toEqual(PASSWORD_RULES.map((rule) => `${rule.key}: waiting`));
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '16 to 128 characters',
      'An uppercase letter, a lowercase letter, a digit and a special character',
      'No spaces',
      'No character three times in a row',
      'No four in a row in order, such as 1234 or abcd',
      'No easy word such as “password” or “admin”',
      "Not the account's name or email address",
    ]);
  });

  it('ticks each rule the typed password meets and says which are not met yet', () => {
    const { rerender } = render(<PasswordChecklist value="brisk7!1234" personal={['Rohit', 'Sharma']} />);
    expect(states()).toEqual(['length: unmet', 'mix: unmet', 'space: met', 'repeat: met', 'run: unmet', 'common: met', 'personal: met']);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('16 to 128 characters (not met yet)');
    rerender(<PasswordChecklist value="Sharma7!Wombat-Hq" personal={['Rohit', 'Sharma']} />);
    expect(states()).toEqual(['length: met', 'mix: met', 'space: met', 'repeat: met', 'run: met', 'common: met', 'personal: unmet']);
    rerender(<PasswordChecklist value="Brisk7!Wombat-Hq" personal={['Rohit', 'Sharma']} />);
    expect(states().every((line) => line.endsWith(': met'))).toBe(true);
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('16 to 128 characters (met)');
  });
});
