import { describe, expect, it } from "vitest";
import { renderCertificatePdf } from "@/modules/courses/certificate-pdf";

const base = {
  verificationId: "NA-ABCD-EFGH-JKLM",
  studentName: "Ifeanyi Okonkwo",
  courseTitle: "Foundations of Forex Trading",
  issuedAt: new Date("2026-12-09T10:00:00Z"),
  finalScore: 87.5,
};

describe("certificate PDF rendering", () => {
  it("renders a real PDF document", async () => {
    const bytes = await renderCertificatePdf(base);

    expect(bytes.length).toBeGreaterThan(2_000);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
  }, 60_000);

  it("handles names outside plain ASCII", async () => {
    const bytes = await renderCertificatePdf({
      ...base,
      studentName: "Ọlá Øyvind 李",
      courseTitle: "Advanced Risk Management — Positionsgröße",
    });

    expect(bytes.length).toBeGreaterThan(2_000);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
  }, 60_000);
});
