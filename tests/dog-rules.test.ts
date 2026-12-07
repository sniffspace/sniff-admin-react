// 3 Dec 2026 (owner: validation as in the new system, and its blocked words across the whole admin): the dog form checks
// a value on the screen with the server's own rules and words, so the message before sending and the one the server
// would give are the same. The cases are node-admin tests/dogs-qc4.test.js "wording" cases, as the full server
// path answers them (the Joi schema first, then strictChangeError), plus the create schema's own order.
import { describe, expect, it } from 'vitest';
import { blockedWordsIn, dogChangeError, readWeight } from '@/modules/dogs/dogRules';
import type { DogRuleKey } from '@/modules/dogs/dogRules';
import { checkDogForm, dogCreateBody, dogEditBody, dogFieldChanged, emptyDogForm } from '@/modules/dogs/dogFormModel';
import type { DogOptions } from '@/modules/dogs/api';

/* Words from the server's real lists (customers.edit RESTRICTED_NAME_WORDS / RESTRICTED_FREE_TEXT_WORDS). */
const OPTIONS = {
  limits: { name: 15, breed: 22, description: 2000, weight: 200, breed_min: 3, description_min: 6 },
  blocked_words: { name: ['admin', 'sniff', 'ato', 'sniffspace', 'support'], free_text: ['sniffspace', 'admin', 'ato', 'rspca'] },
} as unknown as DogOptions;
const TODAY = '2026-12-03';

describe('the dog rules on the screen read as the server does', () => {
  it('refuses in the server\'s words, in the server\'s order (edit)', () => {
    const cases: [DogRuleKey, string, string][] = [
      ['name', '', 'Please enter the dog name.'],
      ['name', 'Abcdefghijklmnop', 'Maximum 15 characters allowed for dog name'],
      ['name', 'Rex<', 'Dog name cannot contain the < or > characters'],
      ['name', 'Rex😀', 'Please remove emoji and special symbols - they cannot be saved yet.'],
      ['name', 'Rex ✓', 'Please use standard letters - some accented characters cannot be saved yet.'],
      ['name', 'Rex #1', 'Dog name can only contain letters, numbers, spaces and common name punctuation'],
      ['name', 'R-e-x-y', "Dog name can contain at most 2 of the special characters ' ’ - ."],
      ['name', 'Admin Sniff', '“Admin, Sniff” is not allowed in a name. Please use your real name.'],
      ['name', 'Sniff Admin Ato', '“Sniff, Admin, etc” is not allowed in a name. Please use your real name.'],
      ['breed', 'Ab', 'Minimum 3 characters required'],
      ['breed', 'Abcdefghijklmnopqrstuvw', 'Maximum 22 characters allowed for breed'],
      ['breed', 'Lab 2', "Breed can only contain letters, spaces and ' - . characters"],
      ['breed', 'Lab <b>', 'Breed cannot contain the < or > characters'],
      ['breed', 'Sniffspace Lab', '“Sniffspace” is not allowed here. Please use different wording.'],
      ['description', 'Hi', 'Minimum 6 characters required'],
      ['description', 'x'.repeat(2001), 'Maximum 2000 characters allowed for description'],
      ['description', 'Ask the admin team', '“admin” is not allowed here. Please use different wording.'],
      ['weight', '201', 'Weight cannot exceed 200 kg.'],
      ['weight', '18.5', 'Weight must be entered in whole kilograms.'],
      ['weight', '-3', 'Weight cannot be negative.'],
      ['weight', 'heavy', 'Please enter a valid weight.'],
      ['birthdate', TODAY, 'Date of birth must be a past date'],
      ['birthdate', '2027-01-01', 'Date of birth must be a past date'],
      ['vaccinationdate', TODAY, 'Vaccination due date must be a future date'],
      ['vaccinationdate', '2020-01-01', 'Vaccination due date must be a future date'],
    ];
    for (const [key, value, message] of cases) expect(dogChangeError(key, value, OPTIONS, TODAY), `${key} ${value.slice(0, 30)}`).toBe(message);
  });

  it('lets through what the app lets through', () => {
    const allowed: [DogRuleKey, string][] = [['name', 'Kurumi (Mimi)'], ['name', 'K9'], ['name', 'Dog'], ['breed', 'Jack Russell'], ['breed', ''],
      ['description', 'Loves the park'], ['description', ''], ['weight', '200'], ['weight', ''], ['birthdate', '2026-12-02'], ['vaccinationdate', '2026-12-04']];
    for (const [key, value] of allowed) expect(dogChangeError(key, value, OPTIONS, TODAY), `${key} ${value}`).toBeNull();
  });

  it('a new dog is checked in the create schema\'s order: the length first', () => {
    expect(dogChangeError('name', 'Abcdefghijklmnop<', OPTIONS, TODAY, true)).toBe('Maximum 15 characters allowed for dog name');
    expect(dogChangeError('name', 'Abcdefghijklmnop<', OPTIONS, TODAY)).toBe('Dog name cannot contain the < or > characters');
    expect(dogChangeError('breed', `${'a'.repeat(30)}<`, OPTIONS, TODAY, true)).toBe('Maximum 22 characters allowed for breed');
    expect(dogChangeError('weight', '3000000000', OPTIONS, TODAY, true)).toBe('Weight cannot exceed 200 kg.');
    expect(dogChangeError('weight', '3000000000', OPTIONS, TODAY)).toBe('Please enter a valid weight.');
  });

  it('finds blocked words as typed, each once, split on anything that is not a letter or a digit', () => {
    expect(blockedWordsIn('admin-Admin_ADMIN sniff', ['admin', 'sniff'])).toEqual(['admin', 'sniff']);
    expect(blockedWordsIn('Administrator', ['admin'])).toEqual([]);
    expect(readWeight('')).toEqual({ value: null, error: null });
    expect(readWeight(' 18 ')).toEqual({ value: 18, error: null });
  });
});

describe('the dog form sends only what changed', () => {
  const stored = { ...emptyDogForm(), name: 'Sir Barksalot the Third ', breed: 'Lab', birthdate: '2020-01-01', gender: 'male', vaccinationdate: '2030-01-01',
    size: '2', weight: '20', behaviourtraits: ['Reactive', 'Anxious'], active: true, suspended: false };

  it('an untouched legacy value is never checked, and stray spaces or a reordered list are no change', () => {
    const values = { ...stored, name: 'Sir Barksalot the Third', behaviourtraits: ['Anxious', 'Reactive'], breed: 'Poodle' };
    expect(dogFieldChanged(values, stored, 'name')).toBe(false);
    expect(dogFieldChanged(values, stored, 'behaviourtraits')).toBe(false);
    expect(checkDogForm(values, stored, OPTIONS, TODAY)).toEqual({});
    expect(dogEditBody(values, stored)).toEqual({ name: 'Sir Barksalot the Third', breed: 'Poodle' });
  });

  it('a required value that is there cannot be emptied; one a legacy dog never had stays allowed', () => {
    expect(checkDogForm({ ...stored, birthdate: '', gender: '' }, stored, OPTIONS, TODAY)).toEqual({
      birthdate: "Please select the dog's birthdate.", gender: "Please select the dog's gender." });
    const legacy = { ...stored, size: '' };
    expect(checkDogForm({ ...legacy, breed: 'Poodle' }, legacy, OPTIONS, TODAY)).toEqual({});
  });

  it('a new dog is checked whole and sent in the API\'s types', () => {
    expect(Object.keys(checkDogForm(emptyDogForm(), null, OPTIONS, TODAY)).sort()).toEqual(['birthdate', 'gender', 'name', 'size', 'vaccinationdate']);
    const values = { ...emptyDogForm(), name: ' Bella ', birthdate: '2021-05-04', gender: 'female', vaccinationdate: '2027-01-01', size: '3', weight: '18',
      energylevel: 'High', behaviourtraits: ['Anxious'] };
    expect(checkDogForm(values, null, OPTIONS, TODAY)).toEqual({});
    expect(dogCreateBody(values, 42)).toEqual({ owner_id: 42, name: 'Bella', birthdate: '2021-05-04', gender: 'female', vaccinationdate: '2027-01-01',
      size: 3, weight: 18, desexed: false, energylevel: 'High', behaviourtraits: ['Anxious'] });
  });
});
