import type { DogOptions } from './api';

/*
 * The new system's rules for a dog field, checked on the screen before anything is sent (owner, 3 Dec 2026:
 * validation and blocked words as in the new system). Word for word what node-admin answers
 * (dogs.validator.js, then dogs.status.js strictChangeError - itself sniff-node's createDogSchema plus the app
 * form's minimums), in the same order, so a message on the screen and one from the server read the same.
 * The blocked words and the limits come from the API (GET /dogs/options); the server checks every save again.
 */

export const EMOJI_MESSAGE = 'Please remove emoji and special symbols - they cannot be saved yet.';
export const NOT_LATIN1_MESSAGE = 'Please use standard letters - some accented characters cannot be saved yet.';
const ASTRAL = /[\u{10000}-\u{10FFFF}]/u;
const NAME_PATTERN = /^[A-Za-z0-9À-ÖØ-öø-ÿ'’. \-()/,"“”&!@`]+$/;
const BREED_PATTERN = /^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/;

/** The parts of the dog options the rules read. */
export type DogRuleOptions = Pick<DogOptions, 'limits' | 'blocked_words'>;

/**
 * The blocked words in a text, as typed, each once, in the order they appear: the text is split on anything
 * that is not a letter or a digit and every piece is looked up in lower case (sniff-node findRestrictedNameWords).
 *
 * @param {string} value - The text to check.
 * @param {readonly string[]} list - The blocked words, in lower case.
 * @returns {string[]} The blocked words found.
 */
export function blockedWordsIn(value: string, list: readonly string[]): string[] {
  const blocked = new Set(list);
  const seen = new Set<string>();
  const found: string[] = [];
  for (const word of value.split(/[^a-z0-9]+/i).filter(Boolean)) {
    const lower = word.toLowerCase();
    if (blocked.has(lower) && !seen.has(lower)) {
      seen.add(lower);
      found.push(word);
    }
  }
  return found;
}

/**
 * The quoted word list of a blocked-word message: two words, then "etc" (sniff-node formatRestrictedWordList).
 *
 * @param {string[]} words - The blocked words found.
 * @returns {string} The words to quote.
 */
const wordList = (words: string[]) => (words.length > 2 ? `${words.slice(0, 2).join(', ')}, etc` : words.join(', '));

/**
 * Reads the weight box: empty is no weight; anything else must be a whole number of kilograms.
 *
 * @param {string} text - What is in the weight box.
 * @returns {{ value: number | null, error: string | null }} The weight, or why it cannot be read.
 */
export function readWeight(text: string): { value: number | null; error: string | null } {
  const raw = text.trim();
  if (!raw) return { value: null, error: null };
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return { value: null, error: 'Please enter a valid weight.' };
  const value = Number(raw);
  if (!Number.isInteger(value)) return { value: null, error: 'Weight must be entered in whole kilograms.' };
  if (value < 0) return { value: null, error: 'Weight cannot be negative.' };
  if (value > 2147483647) return { value: null, error: 'Please enter a valid weight.' };
  return { value, error: null };
}

export type DogRuleKey = 'name' | 'breed' | 'description' | 'weight' | 'birthdate' | 'vaccinationdate';

/**
 * Why a new value for a dog field is refused, in the server's words. Called only for a value that changed (an
 * unchanged old value is never checked, so a legacy dog stays editable), and for every field of a new dog.
 *
 * @param {DogRuleKey} key - The field.
 * @param {string} value - Its new value as typed or picked ('' for none; a day as 'YYYY-MM-DD').
 * @param {DogRuleOptions} options - The limits and blocked words from the API.
 * @param {string} today - Today on the site's calendar ('YYYY-MM-DD').
 * @param {boolean} [creating] - A new dog: the server's create schema checks the length first (max before the
 *   < > and emoji checks), the edit schema after them, so the same wrong value gets the same message here.
 * @returns {string | null} The message for under the field, or null when the value is allowed.
 */
export function dogChangeError(key: DogRuleKey, value: string, options: DogRuleOptions, today: string, creating = false): string | null {
  const { limits, blocked_words: blocked } = options;
  const text = value.trim();
  if (key === 'name') {
    if (!text) return 'Please enter the dog name.';
    if (creating && text.length > limits.name) return `Maximum ${limits.name} characters allowed for dog name`;
    if (/[<>]/.test(text)) return 'Dog name cannot contain the < or > characters';
    if (ASTRAL.test(text)) return EMOJI_MESSAGE;
    if ([...text].some((ch) => (ch.codePointAt(0) ?? 0) > 0xff)) return NOT_LATIN1_MESSAGE;
    if (text.length > limits.name) return `Maximum ${limits.name} characters allowed for dog name`;
    if (!NAME_PATTERN.test(text)) return 'Dog name can only contain letters, numbers, spaces and common name punctuation';
    if ((text.match(/['’.-]/g) || []).length > 2) return "Dog name can contain at most 2 of the special characters ' ’ - .";
    const words = blockedWordsIn(text, blocked.name);
    if (words.length) return `“${wordList(words)}” is not allowed in a name. Please use your real name.`;
    return null;
  }
  if (key === 'breed' || key === 'description') {
    if (!text) return null;
    const label = key === 'breed' ? 'Breed' : 'Description';
    const min = key === 'breed' ? limits.breed_min : limits.description_min;
    const max = key === 'breed' ? limits.breed : limits.description;
    if (creating && text.length > max) return `Maximum ${max} characters allowed for ${key}`;
    if (/[<>]/.test(text)) return `${label} cannot contain the < or > characters`;
    if (ASTRAL.test(text)) return EMOJI_MESSAGE;
    if (text.length < min) return `Minimum ${min} characters required`;
    if (text.length > max) return `Maximum ${max} characters allowed for ${key}`;
    if (key === 'breed' && !BREED_PATTERN.test(text)) return "Breed can only contain letters, spaces and ' - . characters";
    const words = blockedWordsIn(text, blocked.free_text);
    if (words.length) return `“${wordList(words)}” is not allowed here. Please use different wording.`;
    return null;
  }
  if (key === 'weight') {
    const weight = readWeight(value);
    // The create schema's own ceiling is 200 kg, so a huge number gets the 200 kg message there.
    if (creating && weight.error === 'Please enter a valid weight.' && /^\d+$/.test(value.trim())) return `Weight cannot exceed ${limits.weight} kg.`;
    if (weight.error) return weight.error;
    if (weight.value != null && weight.value > limits.weight) return `Weight cannot exceed ${limits.weight} kg.`;
    return null;
  }
  if (key === 'birthdate') return text && text >= today ? 'Date of birth must be a past date' : null;
  return text && text <= today ? 'Vaccination due date must be a future date' : null;
}

/** The new system's words for a required dog field left empty (sniff-node createDogSchema, the app's form). */
export const REQUIRED_MESSAGES = Object.freeze({
  owner_id: 'Select the dog owner.',
  name: 'Please enter the dog name.',
  birthdate: "Please select the dog's birthdate.",
  gender: "Please select the dog's gender.",
  vaccinationdate: 'Please select the vaccination due date.',
  size: 'Please select the size of your dog.',
});
