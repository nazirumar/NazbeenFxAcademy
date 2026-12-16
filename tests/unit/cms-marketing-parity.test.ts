import { describe, expect, it } from "vitest";
import { buildAboutCmsInput, buildContactCmsInput, buildResourcesCmsInput } from "@/modules/cms/marketing-parity";

describe("marketing CMS parity builders", () => {
  it("builds reviewed static About draft input", () => {
    const input = buildAboutCmsInput();
    expect(input.key).toBe("about");
    expect(input.status).toBe("DRAFT");
    expect(input.seo?.canonicalPath).toBe("/about");
    expect(input.blocks[0]).toMatchObject({ type: "HERO", heading: "About the Academy" });
    expect(input.blocks.some((b) => b.type === "FEATURE_GRID")).toBe(true);
  });

  it("builds reviewed static Contact draft input", () => {
    const input = buildContactCmsInput();
    expect(input.key).toBe("contact");
    expect(input.status).toBe("DRAFT");
    expect(input.seo?.canonicalPath).toBe("/contact");
    expect(input.blocks[0]).toMatchObject({ type: "HERO", heading: "Contact the academy." });
  });

  it("builds reviewed static Resources draft input", () => {
    const input = buildResourcesCmsInput();
    expect(input.key).toBe("resources");
    expect(input.status).toBe("DRAFT");
    expect(input.seo?.canonicalPath).toBe("/resources");
    expect(input.blocks[0]).toMatchObject({ type: "HERO", heading: "Free learning resources." });
  });
});
