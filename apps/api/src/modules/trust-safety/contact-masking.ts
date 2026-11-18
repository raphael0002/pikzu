/**
 * Masks ways to take a deal off the platform in chat: phone numbers (which double as
 * eSewa/Khalti wallet IDs), emails, WhatsApp/Telegram links and bank account numbers.
 * Prices, sizes and years stay readable.
 */
export const MASK = '[hidden — pay in app to stay protected]';

const DEVANAGARI_DIGITS = /[०-९]/g;

const PATTERNS: RegExp[] = [
  // Messaging app links.
  /(?:https?:\/\/)?(?:wa\.me|t\.me|api\.whatsapp\.com|chat\.whatsapp\.com|m\.me)\/\S*/gi,
  // Emails.
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
  // Nepali mobile numbers, with optional +977 and any spacing/dashes.
  /(?<!\d)(?:\+?977[\s.-]*)?9[678](?:[\s.-]*\d){8}(?!\d)/g,
  // Long digit runs: bank accounts, landlines with area codes.
  /(?<!\d)\d{9,}(?!\d)/g,
];

export function maskContactDetails(input: string): { text: string; masked: boolean } {
  let text = input.replace(DEVANAGARI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0966));
  let masked = false;
  for (const pattern of PATTERNS) {
    text = text.replace(pattern, () => {
      masked = true;
      return MASK;
    });
  }
  return masked ? { text, masked } : { text: input, masked: false };
}
