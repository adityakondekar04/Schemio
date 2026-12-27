const DEFAULT_ADMIN_EMAILS = ["adityakondekar2104@gmail.com"];

/**
 * Returns the normalized set of administrator emails allowed to publish
 * scholarships/schemes from the Dashboard Admin Studio.
 */
export function getAdminEmails(): Set<string> {
  const fromEnv = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return new Set([...DEFAULT_ADMIN_EMAILS, ...fromEnv]);
}

/**
 * Strict server-side admin check by verified account email.
 */
export function isAdminEmail(email?: string | null): boolean {
  if (!email || typeof email !== "string") return false;
  return getAdminEmails().has(email.trim().toLowerCase());
}
