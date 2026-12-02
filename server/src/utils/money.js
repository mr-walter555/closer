export function formatMoney(amount, currency = 'NGN') {
  try {
    return new Intl.NumberFormat('en-NG', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `${currency} ${Number(amount).toLocaleString()}`;
  }
}

/** Paystack wants the smallest unit (kobo for NGN). */
export const toMinor = (amount) => Math.round(Number(amount) * 100);
export const fromMinor = (amount) => Number(amount) / 100;

/** YYYY-MM-DD for a date in a given IANA timezone. */
export function dayKey(date, timeZone = 'Africa/Lagos') {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
