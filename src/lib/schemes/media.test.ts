import { describe, expect, it } from "vitest";
import { getSchemeMedia, getSchemeMediaAlt, SCHEME_MEDIA } from "./media";

describe("scheme minimalist SVG illustration media resolver", () => {
  it("provides local SVG illustrations for all seeded schemes", () => {
    for (const [slug, asset] of Object.entries(SCHEME_MEDIA)) {
      expect(asset.imageUrl, `slug ${slug}`).toMatch(
        /^\/illustrations\/schemes\/[a-z0-9-]+\.svg$/
      );
      expect(asset.alt.en.length).toBeGreaterThan(5);
      expect(asset.alt.hi.length).toBeGreaterThan(3);
      expect(asset.alt.mr.length).toBeGreaterThan(3);
    }
  });

  it("prioritizes admin-uploaded coverImageUrl and tag-matches newly added schemes", () => {
    const custom = getSchemeMedia("custom-scholarship", {
      coverImageUrl: "data:image/png;base64,iVBORw0KGgo=",
    });
    expect(custom.imageUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(custom.isCustomUpload).toBe(true);

    const tagged = getSchemeMedia("new-merit-scholarship", {
      tags: ["scholarship", "student"],
    });
    expect(tagged.imageUrl).toBe(
      "/illustrations/schemes/post-matric-pwd-scholarship.svg"
    );

    const fallback = getSchemeMedia("unknown-new-scheme");
    expect(fallback.imageUrl).toBe("/illustrations/schemes/default-scheme.svg");
    expect(getSchemeMediaAlt("unknown-new-scheme", "en")).toBeTruthy();
  });
});
