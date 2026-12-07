/** Record ids are numbers in every dtm_* table; strings only ever appear in URLs. */
export type Id = number;

/** `YYYY-MM-DD` (a calendar day, no zone) or a full ISO instant - named so a column type says which. */
export type IsoDate = string;
export type IsoDateTime = string;

/** Money is whole cents everywhere in this app; formatting to dollars happens in one place (lib/format). */
export type Cents = number;

export type BadgeTone = 'success' | 'danger' | 'warning' | 'info' | 'neutral' | 'brand' | 'violet';

/** A status colour a list row can carry (owner, 3 Dec 2026): always the colour of that row's status badge. */
export type RowTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral' | 'violet';

/** One status a list shows: the word on its badge, and the colour of the badge, the row and the colour key. */
export interface StatusDef {
  label: string;
  tone: RowTone;
}

export interface Badge {
  label: string;
  tone: BadgeTone;
}

export interface Option {
  value: string;
  label: string;
  /** Shown under the label in selects that have room for it. */
  hint?: string;
  disabled?: boolean;
}

export type OptionInput = string | Option;

export type Align = 'left' | 'center' | 'right';

/** `"0" | "1"` flags are how live stores booleans (ENUM); the API keeps them as strings. */
export type Flag = '0' | '1';
