const DEFAULT_FALLBACK = "/dashboard";

/**
 * Validates an untrusted `next` redirect parameter to prevent open-redirect
 * vulnerabilities. Only permits same-origin relative paths beginning with a
 * single `/`.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback: string = DEFAULT_FALLBACK
): string {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) {
    return fallback;
  }
  // Reject protocol-relative URLs (//evil.com), backslashes, and control chars
  if (
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "http://schemio.local");
    if (parsed.origin !== "http://schemio.local") {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
