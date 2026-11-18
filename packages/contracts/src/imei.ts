/** Listings above this price in IMEI categories need KYC + an NTA MDMS registry check. */
export const IMEI_CHECK_THRESHOLD_PAISA = 1_500_000; // Rs 15,000

/** 15-digit IMEI with a valid Luhn check digit. */
export function isValidImei(value: string): boolean {
  if (!/^\d{15}$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = Number(value[14 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
