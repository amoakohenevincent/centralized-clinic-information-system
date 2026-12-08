/**
 * Ghanaian mobile network prefixes (without leading 0):
 * MTN: 24, 54, 55, 59, 53
 * Telecel (Vodafone): 20, 50
 * AT (AirtelTigo): 26, 56, 27, 57
 * Glo / Expresso / Fixed-mobile: 23, 28
 */
const VALID_GH_PREFIXES = new Set([
  '20',
  '23',
  '24',
  '26',
  '27',
  '28',
  '50',
  '53',
  '54',
  '55',
  '56',
  '57',
  '59',
]);

export interface PhoneNormalizationResult {
  valid: boolean;
  normalized?: string;
  error?: string;
}

/**
 * Validates and normalizes a Ghanaian phone number into E.164 format (+233XXXXXXXXX).
 * Accepts:
 *   - 0241234567 -> +233241234567
 *   - +233241234567 -> +233241234567 (does NOT double prepend +233)
 *   - 233241234567 -> +233241234567
 *   - Formatted spaces/hyphens e.g. "024 123 4567" or "+233 24-123-4567"
 */
export function normalizeGhanaianPhoneNumber(rawInput: string): PhoneNormalizationResult {
  if (!rawInput || typeof rawInput !== 'string') {
    return { valid: false, error: 'Phone number is required.' };
  }

  const cleaned = rawInput.trim().replace(/[\s\-()]/g, '');

  let subscriberDigits = '';

  if (cleaned.startsWith('+233')) {
    subscriberDigits = cleaned.slice(4);
  } else if (cleaned.startsWith('00233')) {
    subscriberDigits = cleaned.slice(5);
  } else if (cleaned.startsWith('233') && cleaned.length === 12) {
    subscriberDigits = cleaned.slice(3);
  } else if (cleaned.startsWith('0') && cleaned.length === 10) {
    subscriberDigits = cleaned.slice(1);
  } else {
    return {
      valid: false,
      error: 'Invalid Ghanaian phone number. Use local format (e.g., 0241234567) or E.164 (+233241234567).',
    };
  }

  if (!/^\d{9}$/.test(subscriberDigits)) {
    return {
      valid: false,
      error: 'Ghanaian phone number must contain exactly 9 subscriber digits after 0 or +233.',
    };
  }

  const prefix = subscriberDigits.slice(0, 2);
  if (!VALID_GH_PREFIXES.has(prefix)) {
    return {
      valid: false,
      error: `Unrecognized Ghanaian mobile network prefix (0${prefix}).`,
    };
  }

  return {
    valid: true,
    normalized: `+233${subscriberDigits}`,
  };
}
