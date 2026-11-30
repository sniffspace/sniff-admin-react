import type { IsoDate, OptionInput } from './common';

export type FormValue = string | number | boolean | string[] | File[] | null | undefined;
export type FormValues = Record<string, FormValue>;

interface FieldBase {
  name: string;
  label: string;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  /** Takes the whole row of a two-column section. */
  fullWidth?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  /** Hidden unless the session holds this permission (e.g. commission fields). */
  permission?: string;
  /* Validation runs at submit and again on every edit once a submit was tried.
     Declared here rather than as HTML attributes so a hidden tab panel cannot
     block the submit without being able to show why. */
  requiredMessage?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: { value: RegExp; message: string };
  validate?: (value: FormValue, values: FormValues) => string | undefined;
}

export interface TextFieldDef extends FieldBase {
  type?: 'text' | 'email' | 'tel' | 'url' | 'password';
  defaultValue?: string;
  /** The app's character tiers: 'name' (letters, space, ' ’ - .), 'name-digits', 'free' (no < >). */
  tier?: 'name' | 'name-digits' | 'free';
}
export interface NumberFieldDef extends FieldBase {
  type: 'number';
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
}
export interface MoneyFieldDef extends FieldBase {
  type: 'money';
  /** Cents in and out; the control shows dollars. */
  defaultValue?: number;
  min?: number;
  max?: number;
}
export interface SelectFieldDef extends FieldBase {
  type: 'select';
  options?: OptionInput[];
  optionsFrom?: string;
  defaultValue?: string;
  searchable?: boolean;
}
export interface MultiSelectFieldDef extends FieldBase {
  type: 'multiselect';
  options?: OptionInput[];
  optionsFrom?: string;
  defaultValue?: string[];
}
export interface RadioFieldDef extends FieldBase {
  type: 'radio';
  options: OptionInput[];
  defaultValue?: string;
}
export interface CheckboxFieldDef extends FieldBase {
  type: 'checkbox';
  defaultValue?: boolean;
  checkboxLabel?: string;
}
export interface DateFieldDef extends FieldBase {
  type: 'date';
  defaultValue?: IsoDate;
  minDate?: IsoDate;
  maxDate?: IsoDate;
}
export interface TimeFieldDef extends FieldBase {
  type: 'time';
  defaultValue?: string;
  /** 30-minute grid, as the app's booking slots. */
  stepMinutes?: number;
}
export interface TextareaFieldDef extends FieldBase {
  type: 'textarea';
  defaultValue?: string;
  rows?: number;
  tier?: 'free';
}
export interface FileFieldDef extends FieldBase {
  type: 'file' | 'file-multi';
  accept?: string[];
  maxFiles?: number;
  maxFileSize?: string;
  /** Existing files (S3 URLs) shown as tiles that can be removed. */
  existing?: { id: string; url: string; name?: string }[];
}

export type FieldDef =
  | TextFieldDef
  | NumberFieldDef
  | MoneyFieldDef
  | SelectFieldDef
  | MultiSelectFieldDef
  | RadioFieldDef
  | CheckboxFieldDef
  | DateFieldDef
  | TimeFieldDef
  | TextareaFieldDef
  | FileFieldDef;

export interface FormSectionDef {
  title: string;
  description?: string;
  fields: FieldDef[];
  /** Two columns on wide screens (default) or one. */
  columns?: 1 | 2;
}

/** The server's validation answer, keyed by field, shown inline next to each control. */
export type FieldErrors = Record<string, string>;
