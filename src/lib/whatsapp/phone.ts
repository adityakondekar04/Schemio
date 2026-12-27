const E164_RE = /^\+[1-9]\d{7,14}$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;

/**
 * Normalizes user-entered phone numbers (primarily Indian mobile formats) into
 * strict E.164 format (`+91XXXXXXXXXX`). Returns `null` when invalid.
 *
 * Accepts:
 * - `+91 98765-43210` -> `+919876543210`
 * - `919876543210`    -> `+919876543210`
 * - `09876543210`     -> `+919876543210`
 * - `9876543210`      -> `+919876543210` (10 digits starting 6-9)
 * - Other valid international `+<country><number>` (8-15 total digits)
 */
export function normalizeE164(input: string | null | undefined): string | null {
  if (!input || typeof input !== "string") return null;

  const stripped = input
    .trim()
    .replace(/^whatsapp:/i, "")
    .replace(/[\s\-().]/g, "");

  if (!stripped) return null;

  let candidate: string;
  if (stripped.startsWith("+")) {
    candidate = stripped;
  } else if (stripped.startsWith("0") && INDIAN_MOBILE_RE.test(stripped.slice(1))) {
    candidate = `+91${stripped.slice(1)}`;
  } else if (stripped.startsWith("91") && stripped.length === 12 && INDIAN_MOBILE_RE.test(stripped.slice(2))) {
    candidate = `+${stripped}`;
  } else if (INDIAN_MOBILE_RE.test(stripped)) {
    candidate = `+91${stripped}`;
  } else {
    return null;
  }

  return E164_RE.test(candidate) ? candidate : null;
}

/**
 * Strips Twilio's `whatsapp:` channel prefix and normalizes to E.164.
 */
export function stripWhatsAppPrefix(raw: string | null | undefined): string | null {
  return normalizeE164(raw);
}

/**
 * Masks an E.164 phone number for logs and UI display:
 * `+919876543210` -> `+91••••••3210`
 */
export function maskPhoneE164(phoneE164: string | null | undefined): string {
  if (!phoneE164 || typeof phoneE164 !== "string") return "••••";
  const clean = phoneE164.replace(/^whatsapp:/i, "").trim();
  if (clean.length <= 6) return "••••";
  const last4 = clean.slice(-4);
  const prefix = clean.startsWith("+91")
    ? "+91"
    : clean.startsWith("+")
      ? clean.slice(0, Math.min(3, clean.length - 4))
      : "";
  const maskedCount = Math.max(4, clean.length - prefix.length - 4);
  return `${prefix}${"•".repeat(maskedCount)}${last4}`;
}
