import { describe, expect, it } from "vitest";
import {
  mergeProfilePatch,
  ProfilePatchSchema,
  SignUpSchema,
} from "@/lib/auth/schemas";

describe("SignUpSchema", () => {
  it("trims and lowercases email and accepts valid input", () => {
    const parsed = SignUpSchema.safeParse({
      name: "  Asha Patil  ",
      email: "  ASHA@Example.COM  ",
      password: "strong-password-123",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Asha Patil");
      expect(parsed.data.email).toBe("asha@example.com");
    }
  });

  it("rejects password longer than 72 UTF-8 bytes", () => {
    const parsed = SignUpSchema.safeParse({
      name: "Asha",
      email: "asha@example.com",
      password: "x".repeat(73),
    });
    expect(parsed.success).toBe(false);
  });
});

describe("mergeProfilePatch", () => {
  it("merges partial updates, clears nullable fields, and drops disabilityTier when disabled", () => {
    const existing = {
      name: "Ramesh",
      state: "Maharashtra",
      occupation: "student",
      hasDisability: true,
      disabilityTier: "80",
    };

    const patch = ProfilePatchSchema.parse({
      age: 24,
      occupation: null,
      hasDisability: false,
      language: "mr",
      role: "caregiver",
    });

    const result = mergeProfilePatch(
      existing,
      { language: "en", role: "self" },
      patch
    );

    expect(result.profile).toEqual({
      name: "Ramesh",
      state: "Maharashtra",
      age: 24,
      hasDisability: false,
      language: "mr",
      role: "caregiver",
    });
    expect(result.preferences).toEqual({ language: "mr", role: "caregiver" });
  });
});
