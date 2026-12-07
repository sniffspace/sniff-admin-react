import { useId } from 'react';
import type { ReactNode } from 'react';
import { Badge, Card, Field, inputClassName, selectClassName, textareaClassName } from '@/components/ui';
import { PhotoField } from '@/components/common/PhotoField';
import { DogDateField } from './DogDateField';
import { DOG_STATUS } from './api';
import type { DogOptions } from './api';
import { dogFieldChanged, shiftDay } from './dogFormModel';
import type { DogFormErrors, DogFormValues, SetDogValue } from './dogFormModel';
import styles from './DogEdit.module.css';

/*
 * The dog form the new-dog and edit pages share: the new system's fields, words, placeholders and rules
 * (owner, 3 Dec 2026: the new system's placeholders, validation and blocked words), each message under
 * its own field, and on the edit page the Status card (myAdmin's Status switch and Suspend / Resume). The values
 * and rules are in dogFormModel.ts.
 */

interface ChoiceGroupProps {
  legend: string;
  value: string;
  choices: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  hint?: string;
  required?: boolean;
}

/**
 * A row of pill-shaped radio buttons (the app's segmented choice: Low / Medium / High, Yes / No). A stored value
 * that is not one of the choices is shown as its own pill, so it is never silently replaced.
 *
 * @param {ChoiceGroupProps} props - The question, its choices and the chosen value.
 * @returns {JSX.Element} The labelled radio group with its hint and message.
 */
function ChoiceGroup({ legend, value, choices, onChange, disabled, error, hint, required }: ChoiceGroupProps) {
  const name = useId();
  const all = value && !choices.some((choice) => choice.value === value) ? [...choices, { value, label: `${value} (stored value)` }] : choices;
  const hintId = `${name}-hint`;
  const errorId = `${name}-error`;
  return (
    <fieldset className={styles.group} aria-describedby={[hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}>
      <legend>{legend}{required ? <span className={styles.required} aria-hidden="true"> *</span> : null}</legend>
      <div className={styles.pills}>
        {all.map((choice) => (
          <label key={choice.value} className={`${styles.pill} ${value === choice.value ? styles.pillOn : ''}`}>
            <input type="radio" className="visually-hidden" name={name} value={choice.value} checked={value === choice.value} disabled={disabled}
              onChange={() => onChange(choice.value)} />
            {choice.label}
          </label>
        ))}
      </div>
      {hint ? <span id={hintId} className={styles.hint}>{hint}</span> : null}
      {error ? <span id={errorId} className={styles.error} role="alert">{error}</span> : null}
    </fieldset>
  );
}

/**
 * A row of pill-shaped tick boxes (behaviour traits, favourite activities). Stored items that are no longer
 * offered stay listed and ticked, so saving never drops them by accident.
 *
 * @param {{ legend: string, value: string[], choices: string[], onChange: (next: string[]) => void, disabled?: boolean, error?: string }} props - The list.
 * @returns {JSX.Element} The labelled group of tick boxes.
 */
function ChipGroup({ legend, value, choices, onChange, disabled, error }: { legend: string; value: string[]; choices: string[]; onChange: (next: string[]) => void; disabled?: boolean; error?: string }) {
  const errorId = useId();
  const all = [...new Set([...choices, ...value])];
  return (
    <fieldset className={styles.group} aria-describedby={error ? errorId : undefined}>
      <legend>{legend}</legend>
      <div className={styles.pills}>
        {all.map((choice) => {
          const on = value.includes(choice);
          return (
            <label key={choice} className={`${styles.pill} ${on ? styles.pillOn : ''}`}>
              <input type="checkbox" className="visually-hidden" checked={on} disabled={disabled}
                onChange={(event) => onChange(event.target.checked ? [...value, choice] : value.filter((item) => item !== choice))} />
              {choice}
            </label>
          );
        })}
      </div>
      {error ? <span id={errorId} className={styles.error} role="alert">{error}</span> : null}
    </fieldset>
  );
}

export interface DogFormCardsProps {
  values: DogFormValues;
  /** The stored values on the edit page; null for a new dog. */
  original: DogFormValues | null;
  errors: DogFormErrors;
  options: DogOptions;
  today: string;
  busy: boolean;
  set: SetDogValue;
  /** The photo saved now (edit page), the new cropped one waiting for Save, and what to do on a change. */
  photo: { current: string | null; file: File | null; onChange: (file: File | null) => void; onError: (message: string | null) => void };
  /** Cards placed before the profile (the new dog's owner). */
  before?: ReactNode;
}

/**
 * The dog's own cards: the profile (photo, name, dates, gender, breed, size, weight) and "About this dog"
 * (description, desexed, socialised, energy, training, traits, activities), in the app's words.
 *
 * @param {DogFormCardsProps} props - The values, their messages, the options and the setter.
 * @returns {JSX.Element} The two cards.
 */
export function DogFormCards({ values, original, errors, options, today, busy, set, photo, before }: DogFormCardsProps) {
  const limits = options.limits;
  const stored = (key: 'name' | 'breed' | 'description') => (original ? original[key].length : 0);
  const text = (key: 'name' | 'breed', label: string, placeholder: string, max: number, required = false) => (
    <Field label={label} required={required} error={errors[key]} hint={`${values[key].length} of ${max} characters`}>
      {({ id, describedBy, invalid }) => (
        <input id={id} className={inputClassName} value={values[key]} placeholder={placeholder} maxLength={Math.max(max, stored(key))}
          autoComplete="off" disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(event) => set(key, event.target.value)} />
      )}
    </Field>
  );
  const select = (key: 'gender' | 'size', label: string, choices: { value: string; label: string }[], hint?: string) => {
    const value = values[key];
    const all = value && !choices.some((choice) => choice.value === value) ? [...choices, { value, label: `${value} (stored value)` }] : choices;
    return (
      <Field label={label} required error={errors[key]} hint={hint}>
        {({ id, describedBy, invalid }) => (
          <select id={id} className={selectClassName} value={value} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined}
            onChange={(event) => set(key, event.target.value)}>
            <option value="" disabled={Boolean(original?.[key])}>Select</option>
            {all.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>
        )}
      </Field>
    );
  };
  /* The vaccination due date: a new or changed date must be after today; the stored date (even a passed one)
     stays as it is until it is changed. */
  const dueMin = shiftDay(today, 1);
  return (
    <>
      {before}
      <Card title="Dog profile" description="The details shown on the dog’s profile, as the owner enters them in the app.">
        <div className={styles.photoRow}>
          <PhotoField label="Add dog photo" hint="Upload dog photo" current={photo.current} file={photo.file} onChange={photo.onChange}
            error={errors.photo} onError={photo.onError} name={values.name.trim() || 'this dog'} round cropTitle="Crop dog photo" disabled={busy} />
        </div>
        <div className={styles.grid}>
          {text('name', 'Dog name', 'e.g. Bella', limits.name, true)}
          <DogDateField label="Date of birth" required value={values.birthdate || null} error={errors.birthdate} max={shiftDay(today, -1)} disabled={busy}
            onChange={(value) => set('birthdate', value ?? '')} />
          {select('gender', 'Gender', options.gender)}
          <DogDateField label="Vaccination due date" required value={values.vaccinationdate || null} error={errors.vaccinationdate}
            hint="If requested by the host, you must present a valid vaccination certificate." min={dueMin} disabled={busy}
            onChange={(value) => set('vaccinationdate', value ?? '')} />
          {text('breed', 'Breed', 'e.g. Border Collie', limits.breed)}
          {select('size', 'Size', options.size.map((choice) => ({ value: String(choice.value), label: choice.label })), 'Estimate dog size to help us match the perfect space')}
          <Field label="Weight (kg)" error={errors.weight} hint={`Whole kilograms, up to ${limits.weight}`}>
            {({ id, describedBy, invalid }) => (
              <input id={id} className={inputClassName} inputMode="numeric" autoComplete="off" placeholder="e.g. 18" value={values.weight} maxLength={12} disabled={busy}
                aria-describedby={describedBy} aria-invalid={invalid || undefined} onChange={(event) => set('weight', event.target.value)} />
            )}
          </Field>
        </div>
      </Card>
      <Card title="About this dog" description="Behaviour and activities shown with the profile.">
        <div className={styles.about}>
          <Field label="Description" error={errors.description} hint={`${values.description.length} of ${limits.description} characters`}>
            {({ id, describedBy, invalid }) => (
              <textarea id={id} className={textareaClassName} rows={5} value={values.description} placeholder="e.g. Friendly and playful, loves fetch and belly rubs"
                maxLength={Math.max(limits.description, stored('description'))} disabled={busy} aria-describedby={describedBy} aria-invalid={invalid || undefined}
                onChange={(event) => set('description', event.target.value)} />
            )}
          </Field>
          <div className={styles.pairs}>
            <ChoiceGroup legend="Desexed?" value={values.desexed ? '1' : '0'} choices={[{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }]} disabled={busy}
              onChange={(value) => set('desexed', value === '1')} />
            <ChoiceGroup legend="Socialised?" value={values.socialisation} choices={[{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }]} disabled={busy}
              error={errors.socialisation} onChange={(value) => set('socialisation', value)} />
            <ChoiceGroup legend="Energy level" value={values.energylevel} choices={options.energy.map((value) => ({ value, label: value }))} disabled={busy}
              error={errors.energylevel} onChange={(value) => set('energylevel', value)} />
            <ChoiceGroup legend="Training level" value={values.training_level} choices={options.training.map((value) => ({ value, label: value }))} disabled={busy}
              error={errors.training_level} onChange={(value) => set('training_level', value)} />
          </div>
          <ChipGroup legend="Behaviour traits" value={values.behaviourtraits} choices={options.behaviour} disabled={busy} error={errors.behaviourtraits}
            onChange={(next) => set('behaviourtraits', next)} />
          <ChipGroup legend="Favourite activities" value={values.favouriteactivities} choices={options.activities} disabled={busy} error={errors.favouriteactivities}
            onChange={(next) => set('favouriteactivities', next)} />
        </div>
      </Card>
    </>
  );
}

export interface DogStatusCardProps {
  values: DogFormValues;
  original: DogFormValues;
  errors: DogFormErrors;
  today: string;
  busy: boolean;
  /** Called when the person picks a profile status. */
  onActive: (active: boolean) => void;
  /** Called when the person picks a suspension (an explicit choice, kept even if the date changes). */
  onSuspended: (suspended: boolean) => void;
  /** True while the suspension follows a changed vaccination due date (no explicit choice made). */
  followsDate: boolean;
}

/**
 * The dog's Status on the edit page, as myAdmin's dog edit has it (owner, 3 Dec 2026: the edit page needs a way to
 * change the status): switched on or off, and suspended or not. Saved with the other fields in one save; nothing
 * is sent to the owner.
 *
 * @param {DogStatusCardProps} props - The two choices, their stored values and what to do on a change.
 * @returns {JSX.Element} The Status card.
 */
export function DogStatusCard({ values, original, errors, today, busy, onActive, onSuspended, followsDate }: DogStatusCardProps) {
  const name = useId();
  const dateChanged = dogFieldChanged(values, original, 'vaccinationdate');
  const datePassed = Boolean(values.vaccinationdate) && values.vaccinationdate < today;
  const option = (group: string, checked: boolean, onPick: () => void, badge: { label: string; tone: (typeof DOG_STATUS)[keyof typeof DOG_STATUS]['tone'] }, text: string) => (
    <label className={`${styles.choice} ${checked ? styles.choiceOn : ''}`}>
      <input type="radio" name={`${name}-${group}`} checked={checked} disabled={busy} onChange={onPick} />
      <Badge tone={badge.tone} dot>{badge.label}</Badge>
      <span className={styles.choiceText}>{text}</span>
    </label>
  );
  return (
    <Card title="Status" description="Saved with the other changes. Nothing is sent to the owner.">
      <fieldset className={styles.group}>
        <legend>Profile</legend>
        <div className={styles.choices}>
          {option('active', values.active, () => onActive(true), DOG_STATUS.active, 'Switched on. It can be booked when nothing else stops it.')}
          {option('active', !values.active, () => onActive(false), DOG_STATUS.inactive, 'Switched off. It cannot be booked.')}
        </div>
        {errors.active ? <span className={styles.error} role="alert">{errors.active}</span> : null}
        {original.active && !values.active ? <span className={styles.hint}>A dog that is part of an upcoming booking cannot be switched off.</span> : null}
      </fieldset>
      <fieldset className={`${styles.group} ${styles.groupGap}`}>
        <legend>Vaccination suspension</legend>
        <div className={styles.choices}>
          {option('suspended', values.suspended === false, () => onSuspended(false), { label: 'Not suspended', tone: DOG_STATUS.active.tone }, 'Bookable while the vaccination is current.')}
          {option('suspended', values.suspended === true, () => onSuspended(true), DOG_STATUS.suspended, 'Blocked from booking until the vaccination is renewed.')}
        </div>
        {errors.suspended ? <span className={styles.error} role="alert">{errors.suspended}</span> : null}
      </fieldset>
      {values.suspended === null ? (
        <p className={`${styles.callout} ${styles.calloutWarn}`}>The stored suspension value needs a look. Choose Suspended or Not suspended.</p>
      ) : null}
      {dateChanged && followsDate && values.vaccinationdate ? (
        <p className={styles.callout}>The suspension follows the new vaccination due date: {values.suspended ? 'suspended' : 'not suspended'}.</p>
      ) : null}
      {dateChanged && values.vaccinationdate ? (
        <p className={styles.callout}>A new vaccination due date starts a new reminder cycle: the owner gets the usual vaccination reminders for that date.</p>
      ) : null}
      {!dateChanged && datePassed && values.suspended === false ? (
        <p className={`${styles.callout} ${styles.calloutWarn}`}>The vaccination due date has passed, so the suspension job will suspend this dog unless the date is renewed.</p>
      ) : null}
    </Card>
  );
}
