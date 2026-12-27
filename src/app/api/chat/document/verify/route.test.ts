import { describe, expect, it } from "vitest";
import { inspectDocumentMagicBytes } from "@/lib/chat/document-verify";

describe("document verification magic-byte inspection", () => {
  it("accepts valid PDF and PNG headers above minimum size", () => {
    const pdfBytes = new Uint8Array(128);
    pdfBytes.set([0x25, 0x50, 0x44, 0x46, 0x2d], 0); // %PDF-
    const pdfResult = inspectDocumentMagicBytes(pdfBytes, "application/pdf");
    expect(pdfResult.valid).toBe(true);
    expect(pdfResult.detectedFormat).toBe("PDF");

    const pngBytes = new Uint8Array(128);
    pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const pngResult = inspectDocumentMagicBytes(pngBytes, "image/png");
    expect(pngResult.valid).toBe(true);
    expect(pngResult.detectedFormat).toBe("PNG");
  });

  it("rejects empty or spoofed non-document files", () => {
    const tiny = new Uint8Array(10);
    expect(inspectDocumentMagicBytes(tiny, "application/pdf").valid).toBe(false);

    const fakePdf = new Uint8Array(128).fill(0x41); // "AAAA..."
    const res = inspectDocumentMagicBytes(fakePdf, "application/pdf");
    expect(res.valid).toBe(false);
    expect(res.detectedFormat).toBeNull();
  });
});
