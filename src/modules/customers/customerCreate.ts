import { blockedWordsIn } from '@/modules/dogs/dogRules';
import type { CustomerCreateOptions, NewCustomer } from './api';

export type CustomerForm = Omit<NewCustomer, 'account_type' | 'user_type'> & {
  account_type: NewCustomer['account_type'] | '';
  user_type: NewCustomer['user_type'] | '';
};
export type FormErrors = Partial<Record<keyof CustomerForm, string>>;
export const emptyCustomer: CustomerForm = {
  firstname: '', lastname: '', email: '', mobile: '', state: '', user_type: '', account_type: '',
  business_name: '', abn: '', is_newsletter: 0,
};

/**
 * Checks the visitor sign-in address and rejects masked identities.
 *
 * @param value - Address typed by the operator.
 * @param max - Maximum address length in the sign-in service.
 * @returns A field message or an empty string.
 */
function emailError(value: string, max: number): string {
  const address = value.trim().toLowerCase();
  if (!address) return 'Please enter the email address.';
  const invalid = 'Please enter a valid email address.';
  const [local, domain, extra] = address.split('@');
  if (address.length > max || !local || !domain || extra !== undefined || local.length > 64 ||
    !/^[a-z0-9!#$%&'+/=?^_`{|}~.-]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return invalid;
  const labels = domain.split('.');
  if (labels.length < 2 || !/^[a-z]{2,63}$/.test(labels.at(-1) ?? '') ||
    labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return invalid;
  return '';
}

/**
 * Checks all fields against the customer rules before any account is submitted.
 *
 * @param form - The current unsubmitted customer profile.
 * @param rules - Limits, states and blocked words from the admin API.
 * @returns Field errors for display next to their inputs.
 */
export function checkCustomer(form: CustomerForm, rules: CustomerCreateOptions): FormErrors {
  const errors: FormErrors = {};
  const { limits, blocked_words: blocked } = rules;
  for (const key of ['firstname', 'lastname'] as const) {
    const value = form[key].trim();
    const label = key === 'firstname' ? 'First name' : 'Last name';
    const words = blockedWordsIn(value, blocked.name);
    if (!value) errors[key] = `Please enter the ${label.toLowerCase()}.`;
    else if (value.length > limits.name) errors[key] = `${label} must be 1 to ${limits.name} characters.`;
    else if (!/^[A-Za-zÀ-ÖØ-öø-ÿ'’. -]+$/.test(value)) errors[key] = `${label} can only contain letters, spaces and ' - . characters.`;
    else if (words.length) errors[key] = `“${words[0]}” is not allowed in a name. Please use a real name.`;
    else if (key === 'firstname' && new TextEncoder().encode(value).length > limits.firstname_bytes) {
      errors.firstname = 'Please shorten the first name so the sign-in service can store it.';
    }
  }
  const email = emailError(form.email, limits.email);
  if (email) errors.email = email;
  const phone = form.mobile.trim();
  const digits = phone.replace(/\D/g, '');
  if (!phone) errors.mobile = 'Please enter the phone number.';
  else if (phone.length > limits.mobile || !/^\+?[\d ()-]+$/.test(phone) ||
    (phone.startsWith('+') && !phone.startsWith('+61')) || !/^(?:61)?0?[23478]\d{8}$/.test(digits)) {
    errors.mobile = 'Please enter a valid Australian phone number.';
  }
  if (!rules.states.some(state => state.value === form.state)) errors.state = 'Please select a state.';
  if (!form.account_type) errors.account_type = 'Please select how they use SniffSpace.';
  if (!form.user_type) errors.user_type = 'Please select personal or business.';
  if (form.user_type === '1') {
    const name = form.business_name.trim();
    const words = blockedWordsIn(name, blocked.free_text);
    if (name.length > limits.business_name) errors.business_name = 'Business name must be 100 characters or less.';
    else if (/[<>]/.test(name)) errors.business_name = 'Business name cannot contain the < or > characters.';
    else if (words.length) errors.business_name = `“${words[0]}” is not allowed here.`;
    if (!/^\d{11}$/.test(form.abn.trim())) errors.abn = 'Please enter the 11-digit ABN number.';
  }
  return errors;
}
