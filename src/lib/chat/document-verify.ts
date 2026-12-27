export const MAX_DOCUMENT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_DOCUMENT_FILE_BYTES = 64;

export const ALLOWED_DOCUMENT_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

/**
 * Inspects leading binary magic bytes to verify an uploaded document actually
 * matches a supported PDF/JPEG/PNG/WEBP file format (not an empty or spoofed file).
 */
export function inspectDocumentMagicBytes(
  bytes: Uint8Array,
  declaredMime: string
): { valid: boolean; detectedFormat: string | null; reason?: string } {
  if (bytes.length < MIN_DOCUMENT_FILE_BYTES) {
    return {
      valid: false,
      detectedFormat: null,
      reason: "File is too small or empty to be a valid document scan.",
    };
  }

  // %PDF-
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { valid: true, detectedFormat: "PDF" };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedFormat: "JPEG" };
  }

  // PNG: 89 50 4E 47
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { valid: true, detectedFormat: "PNG" };
  }

  // WEBP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedFormat: "WEBP" };
  }

  return {
    valid: false,
    detectedFormat: null,
    reason: `Uploaded file (${declaredMime || "unknown type"}) did not match a valid PDF, JPEG, PNG, or WEBP document header.`,
  };
}
