// Pure helpers for manual payment details, small enough for the phone to import without the server rules.
// No data and no payment numbers live here.

/** 03XXXXXXXXX or +923XXXXXXXXX, spaces and dashes ignored. Stored as 03XXXXXXXXX. Null when it is not a Pakistani mobile number. */
export function normalizePkMobile(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\s-]/g, '');
  if (/^03\d{9}$/.test(text)) return text;
  if (/^\+923\d{9}$/.test(text)) return '0' + text.slice(3);
  return null;
}
/** PK, two check digits and 20 letters or digits: 24 characters in all. Spaces ignored. Stored without spaces, upper case. */
export function normalizeIban(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, '').toUpperCase();
  return /^PK\d{2}[A-Z0-9]{20}$/.test(text) ? text : null;
}

/** 03000000000 -> 0300 0000000. Anything else is returned as typed. */
export const groupMobile = (value: string) => /^03\d{9}$/.test(value) ? `${value.slice(0, 4)} ${value.slice(4)}` : value;
/** Groups of four characters, for reading an account number aloud. */
export const groupAccount = (value: string) => value.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
/** wa.me wants the number in international form without a plus: 03000000000 -> 923000000000. Null if it is not a mobile number. */
export function waDigits(value: string | null | undefined): string | null {
  const normal = normalizePkMobile(value ?? '');
  return normal ? '92' + normal.slice(1) : null;
}
/** Puts the amount, club name and code into the server's message. One pass, so a club called "{code}" cannot inject anything. */
export function fillTemplate(template: string, values: { amount: string; club: string; code: string }): string {
  return template.replace(/\{(amount|club|code)\}/g, (_, key: 'amount' | 'club' | 'code') => values[key]);
}
export const wholeRupees = (amount: number) => amount.toLocaleString('en-US');
