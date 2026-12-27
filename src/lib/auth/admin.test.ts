import { describe, expect, it } from "vitest";
import { isAdminEmail } from "./admin";

describe("admin authorization email check", () => {
  it("grants admin access to adityakondekar2104@gmail.com case-insensitively", () => {
    expect(isAdminEmail("adityakondekar2104@gmail.com")).toBe(true);
    expect(isAdminEmail("  AdityaKondekar2104@GMAIL.COM ")).toBe(true);
  });

  it("denies admin access to non-admin emails and empty values", () => {
    expect(isAdminEmail("citizen@example.com")).toBe(false);
    expect(isAdminEmail("")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail(undefined)).toBe(false);
  });
});
