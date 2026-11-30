import styles from './Contact.module.css';

/**
 * Formats a phone number for reading: an Australian mobile as "0412 345 678", with the
 * country code as "+61 412 345 678", a landline as "02 1234 5678". Anything else is
 * returned as typed.
 *
 * @param value - The stored number.
 * @returns The number grouped for reading.
 */
export function formatPhone(value: string): string {
  const raw = value.trim();
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^04\d{8}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  if (/^\+614\d{8}$/.test(digits)) return `+61 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`;
  if (/^614\d{8}$/.test(digits)) return `+61 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  if (/^0[2378]\d{8}$/.test(digits)) return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
  return raw;
}

/** A masked or placeholder value ("04******75", "Hidden") is never a link: it would dial or mail nothing real. */
const isReal = (value: string) => !value.includes('*') && !/hidden|not available|not in the/i.test(value);

/**
 * A mobile or phone number, grouped for reading and linked so a click starts a call.
 *
 * @param props.value - The stored number; empty shows a dash, a masked value shows as text.
 * @returns The number as a link, as text, or a dash.
 */
export function PhoneLink({ value }: { value?: string | null }) {
  const text = (value ?? '').trim();
  if (!text) return <span className="text-muted">—</span>;
  if (!isReal(text) || text.replace(/\D/g, '').length < 8) return <span>{text}</span>;
  return (
    <a className={styles.contact} href={`tel:${text.replace(/[^\d+]/g, '')}`}>
      {formatPhone(text)}
    </a>
  );
}

/**
 * An email address, linked so a click opens a new message.
 *
 * @param props.value - The stored address; empty shows a dash, a masked value shows as text.
 * @returns The address as a link, as text, or a dash.
 */
export function EmailLink({ value }: { value?: string | null }) {
  const text = (value ?? '').trim();
  if (!text) return <span className="text-muted">—</span>;
  if (!isReal(text) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return <span>{text}</span>;
  return (
    <a className={styles.contact} href={`mailto:${text}`}>
      {text}
    </a>
  );
}
