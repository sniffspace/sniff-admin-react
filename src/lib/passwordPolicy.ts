/*
 * The one rule for a NEW admin password (owner, 22 Dec 2026): at least 16 characters and hard to guess.
 * The server holds the same rule in node-admin/src/helpers/password-policy.helper.js and has the last
 * word; both are tested against node-admin/tests/password-policy.cases.json, so they answer in the same
 * words. Signing in is not checked against it: a password chosen under an older rule keeps working.
 */

/** The fewest characters a new password may have. */
export const PASSWORD_MIN = 16;
/** The most characters a new password may have. */
export const PASSWORD_MAX = 128;

/** What each refusal says, in the order the checks run. */
export const PASSWORD_MESSAGES = {
  short: `Password must have at least ${PASSWORD_MIN} characters.`,
  long: `Password can be up to ${PASSWORD_MAX} characters.`,
  space: 'Spaces and other invisible characters are not allowed in the password.',
  mix: 'Password must have at least one uppercase letter, one lowercase letter, one digit and one special character.',
  repeat: 'Password cannot use the same character three or more times in a row.',
  run: 'Password cannot contain four characters in a row in order, such as 1234 or abcd.',
  common: 'Password cannot contain an easy word such as “password”, “admin” or “qwerty”.',
  personal: "Password cannot contain the account's name or email address.",
} as const;

/** The hint under a new password field. */
export const PASSWORD_HINT = `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters with an uppercase letter, a lowercase letter, a digit and a special character. No spaces.`;

/** The account's own names and email address; anything that is not text is ignored. */
export type PersonalWords = readonly unknown[];

/** Words a password may not contain, in lower case: the ones every guessing list tries first. */
const EASY_WORDS = ['password', 'passw0rd', 'p@ssword', 'p@ssw0rd', 'qwerty', 'asdfgh', 'zxcvbn', 'letmein', 'welcome', 'iloveyou', 'admin', 'sniffspace'];

/** The shortest personal word worth matching: a shorter one ("Al", "Ng") sits inside ordinary words. */
const PERSONAL_MIN = 4;

/** Whitespace, control characters and zero-width characters: nothing a person can see or reliably type again. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what this refuses
const INVISIBLE = /[\s\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2060\ufeff]/;

/**
 * Whether the text holds four letters or four digits in a row in order, forwards or backwards (1234, dcba).
 *
 * @param {string} value - The password.
 * @returns {boolean} True when it holds such a run.
 */
function hasRun(value: string): boolean {
  const lower = value.toLowerCase();
  const kind = (code: number) => (code >= 48 && code <= 57 ? 'digit' : code >= 97 && code <= 122 ? 'letter' : '');
  for (let i = 0; i + 3 < lower.length; i += 1) {
    const codes = [0, 1, 2, 3].map((k) => lower.charCodeAt(i + k));
    const first = kind(codes[0]!);
    if (!first || codes.some((code) => kind(code) !== first)) continue;
    const step = codes[1]! - codes[0]!;
    if ((step === 1 || step === -1) && codes[2]! - codes[1]! === step && codes[3]! - codes[2]! === step) return true;
  }
  return false;
}

/**
 * The account's own words a password may not contain: each part of a name, and the part of an email
 * address before the @ (its domain is shared by everybody at that address, so it is not the person's word).
 *
 * @param {PersonalWords} values - Names and email addresses.
 * @returns {string[]} The words, in lower case, of four characters or more.
 */
function personalWords(values: PersonalWords): string[] {
  const words = new Set<string>();
  for (const value of values) {
    if (typeof value !== 'string') continue;
    const own = value.trim().toLowerCase().split('@')[0] ?? '';
    for (const word of own.split(/[^\p{L}\p{N}]+/u)) if (Array.from(word).length >= PERSONAL_MIN) words.add(word);
  }
  return [...words];
}

/** Each part of the rule on its own, so the list under the field can tick them one by one. */
const CHECKS = {
  length: (value: string) => {
    const length = Array.from(value).length;
    return length >= PASSWORD_MIN && length <= PASSWORD_MAX;
  },
  space: (value: string) => !INVISIBLE.test(value),
  mix: (value: string) => /[A-Z]/.test(value) && /[a-z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9\s]/.test(value),
  repeat: (value: string) => !/(.)\1\1/u.test(value),
  run: (value: string) => !hasRun(value),
  common: (value: string) => !EASY_WORDS.some((word) => value.toLowerCase().includes(word)),
  personal: (value: string, personal: PersonalWords) => !personalWords(personal).some((word) => value.toLowerCase().includes(word)),
};

/** The rules as the list under the field shows them. */
export const PASSWORD_RULES: readonly { key: keyof typeof CHECKS; label: string }[] = [
  { key: 'length', label: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters` },
  { key: 'mix', label: 'An uppercase letter, a lowercase letter, a digit and a special character' },
  { key: 'space', label: 'No spaces' },
  { key: 'repeat', label: 'No character three times in a row' },
  { key: 'run', label: 'No four in a row in order, such as 1234 or abcd' },
  { key: 'common', label: 'No easy word such as “password” or “admin”' },
  { key: 'personal', label: "Not the account's name or email address" },
];

/**
 * Whether the typed password meets one rule of the list.
 *
 * @param {keyof typeof CHECKS} key - The rule.
 * @param {string} value - The password as typed.
 * @param {PersonalWords} [personal] - The account's own names and email address.
 * @returns {boolean} True when the rule is met.
 */
export function passwordRuleMet(key: keyof typeof CHECKS, value: string, personal: PersonalWords = []): boolean {
  return CHECKS[key](value, personal);
}

/**
 * What is wrong with a new password, in the words the server uses.
 *
 * @param {unknown} value - The password as typed.
 * @param {PersonalWords} [personal] - The account's own names and email address.
 * @returns {string | null} The message, or null when the password is acceptable.
 */
export function passwordProblem(value: unknown, personal: PersonalWords = []): string | null {
  if (typeof value !== 'string') return PASSWORD_MESSAGES.short;
  const length = Array.from(value).length;
  if (length < PASSWORD_MIN) return PASSWORD_MESSAGES.short;
  if (length > PASSWORD_MAX) return PASSWORD_MESSAGES.long;
  if (!CHECKS.space(value)) return PASSWORD_MESSAGES.space;
  if (!CHECKS.mix(value)) return PASSWORD_MESSAGES.mix;
  if (!CHECKS.repeat(value)) return PASSWORD_MESSAGES.repeat;
  if (!CHECKS.run(value)) return PASSWORD_MESSAGES.run;
  if (!CHECKS.common(value)) return PASSWORD_MESSAGES.common;
  if (!CHECKS.personal(value, personal)) return PASSWORD_MESSAGES.personal;
  return null;
}
