// Who owes a bill: the customer's name (needed) and phone number (optional). Kept on the bill inside the club's own data, on the phone
// and (for Pro) in the club's cloud copy. It is never part of the usage figures CueCloud receives or of the WhatsApp summary.

export interface Customer { name: string; phone?: string }

export const CUSTOMER_NAME_MAX = 60;

/** A clean copy of what was typed, or an error the person can act on. The same rules run on the phone, the website and the server. */
export function cleanCustomer(input: unknown): Customer {
  const raw = (input && typeof input === 'object' ? input : {}) as { name?: unknown; phone?: unknown };
  const name = typeof raw.name === 'string' ? raw.name.replace(/\s+/g, ' ').trim() : '';
  if (name.length < 2) throw new Error('Enter the customer’s name.');
  if (name.length > CUSTOMER_NAME_MAX) throw new Error(`Use ${CUSTOMER_NAME_MAX} characters or fewer for the name.`);
  const typed = typeof raw.phone === 'string' ? raw.phone.replace(/[\s().-]/g, '') : '';
  if (raw.phone !== undefined && raw.phone !== null && typeof raw.phone !== 'string') throw new Error('Enter the phone number as digits.');
  if (!typed) return { name };
  if (!/^\+?\d{7,15}$/.test(typed)) throw new Error('Enter a phone number of 7 to 15 digits, or leave it empty.');
  return { name, phone: typed };
}

/** The same person whether the number was typed 0300… or +92 300…; without a number, the same name (any spelling of case and spaces). */
export function customerKey(customer: Customer): string {
  if (customer.phone) {
    const digits = customer.phone.replace(/\D/g, '');
    return 'p:' + (digits.startsWith('92') && digits.length === 12 ? '0' + digits.slice(2) : digits);
  }
  return 'n:' + customer.name.toLowerCase();
}

/** Digits for a wa.me link (Pakistani mobiles to 92…), or null when the number cannot be messaged that way. */
export function whatsappDigits(phone: string | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (/^03\d{9}$/.test(digits)) return '92' + digits.slice(1);
  if (/^923\d{9}$/.test(digits)) return digits;
  return phone.startsWith('+') && digits.length >= 10 ? digits : null;
}
