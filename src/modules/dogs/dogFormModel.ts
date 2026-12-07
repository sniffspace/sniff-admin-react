import { ApiError, fieldOf } from '@/lib/http';
import type { Dog, DogCreate, DogEdit, DogOptions } from './api';
import { REQUIRED_MESSAGES, dogChangeError, readWeight } from './dogRules';
import type { DogRuleKey } from './dogRules';

/*
 * The dog form's values and rules, shared by the new-dog and edit pages (DogForm.tsx draws them): what the form
 * starts with, what is checked on the screen before sending (the server's own rules, sniff-node's words), and
 * what is sent - only what changed on an edit.
 */

/** The form's values as typed: text stays text until it is sent, so a wrong entry can be named in words. */
export interface DogFormValues {
  name: string;
  breed: string;
  description: string;
  birthdate: string;
  vaccinationdate: string;
  gender: string;
  size: string;
  weight: string;
  desexed: boolean;
  /** '1' yes, '0' no, '' not answered. */
  socialisation: string;
  energylevel: string;
  training_level: string;
  behaviourtraits: string[];
  favouriteactivities: string[];
  /** Switched on (edit only: a new dog always starts switched off). */
  active: boolean;
  /** Suspended; null while the stored value is neither 0 nor 1 (the "Needs review" status). */
  suspended: boolean | null;
}
export type DogFormField = keyof DogFormValues | 'photo' | 'owner_id';
export type DogFormErrors = Partial<Record<DogFormField, string>>;
export type SetDogValue = <K extends keyof DogFormValues>(key: K, value: DogFormValues[K]) => void;

/**
 * An empty form for a new dog.
 *
 * @returns {DogFormValues} Fresh values (new arrays each time).
 */
export function emptyDogForm(): DogFormValues {
  return {
    name: '', breed: '', description: '', birthdate: '', vaccinationdate: '', gender: '', size: '', weight: '', desexed: false,
    socialisation: '', energylevel: '', training_level: '', behaviourtraits: [], favouriteactivities: [], active: false, suspended: false,
  };
}

/** A stored day as 'YYYY-MM-DD', or '' for none (a legacy zero date counts as none, and stays untouched). */
const dayOf = (value: string | null | undefined) => {
  const day = value ? String(value).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !day.startsWith('0000') ? day : '';
};

/**
 * The form's starting values for a stored dog, exactly as the API sent them.
 *
 * @param {Dog} dog - The dog record from GET /dogs/:id.
 * @returns {DogFormValues} The values the form starts with (and compares against, to send only what changed).
 */
export function dogFormValues(dog: Dog): DogFormValues {
  const social = dog.socialisation;
  return {
    name: dog.name ?? '', breed: dog.breed ?? '', description: dog.description ?? '',
    birthdate: dayOf(dog.birthdate), vaccinationdate: dayOf(dog.vaccinationdate),
    gender: dog.gender ?? '', size: dog.size == null ? '' : String(dog.size), weight: dog.weight == null ? '' : String(dog.weight),
    desexed: Boolean(dog.desexed),
    // Only a stored 0 or 1 is an answer; anything else shows as not answered and is left as it is unless changed.
    socialisation: social !== null && social !== '' && [0, 1].includes(Number(social)) ? String(Number(social)) : '',
    energylevel: dog.energylevel ?? '', training_level: dog.training_level ?? '',
    behaviourtraits: [...(dog.behaviourtraits ?? [])], favouriteactivities: [...(dog.favouriteactivities ?? [])],
    active: Boolean(dog.active), suspended: dog.suspension_unknown ? null : Boolean(dog.suspended),
  };
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('\u0000') === [...b].sort().join('\u0000');

/**
 * Whether a field differs from its stored value: lists in any order count as the same list, and text that only
 * gained or lost surrounding spaces counts as unchanged (the server trims it, so it would not change either).
 *
 * @param {DogFormValues} values - The form now.
 * @param {DogFormValues} original - The form as it started.
 * @param {keyof DogFormValues} key - The field.
 * @returns {boolean} True when the field changed.
 */
export function dogFieldChanged(values: DogFormValues, original: DogFormValues, key: keyof DogFormValues): boolean {
  const now = values[key];
  const before = original[key];
  if (Array.isArray(now) && Array.isArray(before)) return !sameSet(now, before);
  if (typeof now === 'string' && typeof before === 'string') return now.trim() !== before.trim();
  return now !== before;
}

const RULE_KEYS: DogRuleKey[] = ['name', 'breed', 'description', 'weight', 'birthdate', 'vaccinationdate'];
const REQUIRED_KEYS = ['name', 'birthdate', 'gender', 'vaccinationdate', 'size'] as const;

/**
 * Checks the form on the screen with the server's rules, before anything is sent. A new dog is checked whole; an
 * edit checks only what changed, so a legacy dog stays editable - and a required value that is there cannot be
 * emptied. The server checks every save again; its answer lands under the same field.
 *
 * @param {DogFormValues} values - The form now.
 * @param {DogFormValues | null} original - The stored values (null for a new dog).
 * @param {DogOptions} options - The limits and blocked words from GET /dogs/options.
 * @param {string} today - Today on the site's calendar ('YYYY-MM-DD').
 * @returns {DogFormErrors} One message per field that is refused (empty when the form can be sent).
 */
export function checkDogForm(values: DogFormValues, original: DogFormValues | null, options: DogOptions, today: string): DogFormErrors {
  const errors: DogFormErrors = {};
  for (const key of REQUIRED_KEYS) {
    const empty = !values[key].trim();
    if (empty && (key === 'name' || !original || original[key].trim())) errors[key] = REQUIRED_MESSAGES[key];
  }
  for (const key of RULE_KEYS) {
    if (errors[key] || (original && !dogFieldChanged(values, original, key))) continue;
    const message = dogChangeError(key, values[key], options, today, !original);
    if (message) errors[key] = message;
  }
  return errors;
}

/** The text of a value as it is sent: trimmed, and null when empty. */
const textOrNull = (value: string) => value.trim() || null;
const numberOrNull = (value: string) => (value === '' ? null : Number(value));

/**
 * What an edit sends: the name (the API needs it) and every field that changed, in the API's types.
 *
 * @param {DogFormValues} values - The checked form.
 * @param {DogFormValues} original - The stored values.
 * @returns {Partial<DogEdit> & Pick<DogEdit, 'name'>} The PUT /dogs/:id body.
 */
export function dogEditBody(values: DogFormValues, original: DogFormValues): Partial<DogEdit> & Pick<DogEdit, 'name'> {
  const body: Partial<DogEdit> & Pick<DogEdit, 'name'> = { name: values.name.trim() };
  const changed = (key: keyof DogFormValues) => dogFieldChanged(values, original, key);
  if (changed('breed')) body.breed = textOrNull(values.breed);
  if (changed('description')) body.description = textOrNull(values.description);
  if (changed('birthdate')) body.birthdate = values.birthdate || null;
  if (changed('vaccinationdate')) body.vaccinationdate = values.vaccinationdate || null;
  if (changed('gender')) body.gender = values.gender || null;
  if (changed('size')) body.size = numberOrNull(values.size);
  if (changed('weight')) body.weight = readWeight(values.weight).value;
  if (changed('desexed')) body.desexed = values.desexed;
  if (changed('socialisation')) body.socialisation = numberOrNull(values.socialisation);
  if (changed('energylevel')) body.energylevel = textOrNull(values.energylevel);
  if (changed('training_level')) body.training_level = textOrNull(values.training_level);
  if (changed('behaviourtraits')) body.behaviourtraits = values.behaviourtraits;
  if (changed('favouriteactivities')) body.favouriteactivities = values.favouriteactivities;
  if (changed('active')) body.active = values.active;
  if (changed('suspended') && values.suspended !== null) body.suspended = values.suspended;
  return body;
}

/**
 * What a new dog is created with (POST /dogs), in the API's types; optional fields left empty are not sent.
 *
 * @param {DogFormValues} values - The checked form.
 * @param {number} ownerId - The chosen owner's customer id.
 * @returns {DogCreate} The POST /dogs body.
 */
export function dogCreateBody(values: DogFormValues, ownerId: number): DogCreate {
  const body: DogCreate = {
    owner_id: ownerId, name: values.name.trim(), birthdate: values.birthdate, gender: values.gender, vaccinationdate: values.vaccinationdate,
    size: Number(values.size), weight: readWeight(values.weight).value, desexed: values.desexed,
  };
  if (values.breed.trim()) body.breed = values.breed.trim();
  if (values.description.trim()) body.description = values.description.trim();
  if (values.socialisation !== '') body.socialisation = Number(values.socialisation);
  if (values.energylevel) body.energylevel = values.energylevel;
  if (values.training_level) body.training_level = values.training_level;
  if (values.behaviourtraits.length) body.behaviourtraits = values.behaviourtraits;
  if (values.favouriteactivities.length) body.favouriteactivities = values.favouriteactivities;
  return body;
}

/** A day before or after another 'YYYY-MM-DD' day. */
export const shiftDay = (day: string, by: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
};

/**
 * The form field a refused save belongs to: the server's `data.field` (its first part, for a list item), or the
 * photo for a refused photo or storage answer; null for anything that belongs to no single field.
 *
 * @param {unknown} error - What the save threw.
 * @returns {DogFormField | null} The field to show the message under.
 */
export function dogErrorField(error: unknown): DogFormField | null {
  const field = fieldOf(error)?.split('.')[0];
  if (field) return field === 'owner_id' ? 'owner_id' : (field as DogFormField);
  if (error instanceof ApiError && (error.type === 'photo' || error.type === 'storage')) return 'photo';
  if (error instanceof ApiError && (error.type === 'owner_not_found' || error.type === 'owner_unavailable')) return 'owner_id';
  return null;
}

/**
 * Moves to the first message after a refused save: focuses the first refused control, or brings the first
 * message into view when it belongs to a group (the photo, a set of choices).
 *
 * @param {HTMLElement | null} root - The form.
 * @returns {void}
 */
export function showFirstError(root: HTMLElement | null): void {
  requestAnimationFrame(() => {
    const control = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const message = root?.querySelector<HTMLElement>('[role="alert"]');
    // A message that comes before every refused control (the photo's) is brought into view instead.
    const messageFirst = Boolean(control && message && message.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING);
    const first = messageFirst ? null : control;
    if (first) first.focus();
    // Older engines (and the test DOM) have no scrollIntoView; the message is still announced as an alert.
    else if (message && typeof message.scrollIntoView === 'function') message.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}
