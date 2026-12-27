import { describe, expect, it } from "vitest";
import {
  mergeProfilePatch,
  ProfilePatchSchema,
  SignUpSchema,
} from "@/lib/auth/schemas";

describe("SignUpSchema", () => {
  it("trims and lowercases email, normalizes phone to E.164, and accepts valid input", () => {
    const parsed = SignUpSchema.safeParse({
      name: "  Asha Patil  ",
      email: "  ASHA@Example.COM  ",
      phone: "98765 43210",
      password: "strong-password-123",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Asha Patil");
      expect(parsed.data.email).toBe("asha@example.com");
      expect(parsed.data.phone).toBe("+919876543210");
    }
  });

  it("rejects missing or invalid phone number on sign-up", () => {
    expect(
      SignUpSchema.safeParse({
        name: "Asha",
        email: "asha@example.com",
        password: "strong-password-123",
      }).success
    ).toBe(false);

    expect(
      SignUpSchema.safeParse({
        name: "Asha",
        email: "asha@example.com",
        phone: "12345",
        password: "strong-password-123",
      }).success
    ).toBe(false);
  });

  it("rejects password longer than 72 UTF-8 bytes", () => {
    const parsed = SignUpSchema.safeParse({
      name: "Asha",
      email: "asha@example.com",
      phone: "+919876543210",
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

  it("handles extended eligibility fields and cascading clears", () => {
    const existing = {
      name: "Meera",
      occupation: "salaried",
      salariedSector: "salaried_govt",
      hasDisability: true,
      disabilityTier: "80",
      disabilityPercentage: 85,
      disabilityType: "locomotor",
      ownsAgriculturalLand: true,
      landHectares: 2.5,
    };

    const patch = ProfilePatchSchema.parse({
      occupation: "farmer",
      hasDisability: false,
      ownsAgriculturalLand: false,
      annualIncomeInr: 145000,
      isBpl: true,
      ownsFourWheeler: false,
      hasAadhaar: true,
      hasUdidCard: false,
    });

    const result = mergeProfilePatch(
      existing,
      { language: "en", role: "self" },
      patch
    );

    expect(result.profile.salariedSector).toBeUndefined();
    expect(result.profile.disabilityTier).toBeUndefined();
    expect(result.profile.disabilityPercentage).toBeUndefined();
    expect(result.profile.disabilityType).toBeUndefined();
    expect(result.profile.landHectares).toBeUndefined();
    expect(result.profile.annualIncomeInr).toBe(145000);
    expect(result.profile.isBpl).toBe(true);
    expect(result.profile.ownsFourWheeler).toBe(false);
    expect(result.profile.hasAadhaar).toBe(true);
    expect(result.profile.hasUdidCard).toBe(false);
  });

  it("normalizes valid phone updates, rejects invalid phone strings, and clears empty phone", () => {
    const valid = ProfilePatchSchema.safeParse({ phone: "09876543210" });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.phone).toBe("+919876543210");
    }

    const cleared = ProfilePatchSchema.safeParse({ phone: "" });
    expect(cleared.success).toBe(true);
    if (cleared.success) {
      expect(cleared.data.phone).toBeNull();
    }

    const invalid = ProfilePatchSchema.safeParse({ phone: "not-a-phone" });
    expect(invalid.success).toBe(false);
  });
});
