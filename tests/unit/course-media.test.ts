import { describe, expect, it } from "vitest";
import {
  isManagedAttachmentUrl,
  isSafeExternalUrl,
  mimeTypeForStorageKey,
  parseManagedStorageKey,
  safeDownloadFilename,
  validateCourseResourceUpload,
} from "@/modules/courses/media-validation";
import { attachmentSchema, courseUpdateSchema, lessonSchema } from "@/modules/courses/schemas";
import { resolveMedia } from "@/lib/media";

const KEY = "courses/2026/11111111-2222-4333-8444-555555555555.pdf";

describe("course media URL validation (C4)", () => {
  it("accepts only public HTTPS external URLs", () => {
    expect(isSafeExternalUrl("https://Files.Example.com/worksheet.pdf")).toBe("https://files.example.com/worksheet.pdf");
    expect(isSafeExternalUrl("http://example.com/a.pdf")).toBeNull();
    expect(isSafeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(isSafeExternalUrl("data:application/pdf;base64,AA==")).toBeNull();
    expect(isSafeExternalUrl("https://user:pass@example.com/a.pdf")).toBeNull();
    expect(isSafeExternalUrl("https://localhost/a.pdf")).toBeNull();
    expect(isSafeExternalUrl("https://127.0.0.1/a.pdf")).toBeNull();
    expect(isSafeExternalUrl("https://[::1]/a.pdf")).toBeNull();
    expect(isSafeExternalUrl("https://internal.example.local/a.pdf")).toBeNull();
  });

  it("validates managed storage keys and rejects traversal", () => {
    expect(isManagedAttachmentUrl(`managed://${KEY}`)).toBe(true);
    expect(parseManagedStorageKey(`managed://${KEY}`)).toBe(KEY);
    expect(mimeTypeForStorageKey(KEY)).toBe("application/pdf");
    expect(parseManagedStorageKey("managed://../../etc/passwd")).toBeNull();
    expect(parseManagedStorageKey("managed://courses/2026/not-a-uuid.pdf")).toBeNull();
    expect(parseManagedStorageKey("https://example.com/a.pdf")).toBeNull();
  });

  it("rejects unsafe URLs in authoring schemas", () => {
    expect(attachmentSchema.safeParse({ title: "PDF", url: `managed://${KEY}` }).success).toBe(true);
    expect(attachmentSchema.safeParse({ title: "PDF", url: "https://example.com/a.pdf" }).success).toBe(true);
    expect(attachmentSchema.safeParse({ title: "PDF", url: "javascript:alert(1)" }).success).toBe(false);
    expect(attachmentSchema.safeParse({ title: "PDF", url: "http://example.com/a.pdf" }).success).toBe(false);
    expect(courseUpdateSchema.safeParse({
      title: "Course title",
      slug: "course-title",
      shortDescription: "A short description that is long enough",
      fullDescription: "A full description that is definitely long enough for validation",
      categoryId: "cat1",
      difficulty: "BEGINNER",
      access: "FREE",
      estimatedDurationHours: 2,
      thumbnailUrl: "http://example.com/thumb.png",
    }).success).toBe(false);
    expect(lessonSchema.safeParse({
      title: "Lesson one",
      type: "EMBED",
      status: "DRAFT",
      isRequired: true,
      isPreview: false,
      durationMinutes: 10,
      embedUrl: "javascript:alert(1)",
    }).success).toBe(false);
  });

  it("only normalizes allowlisted embeds", () => {
    expect(resolveMedia("EMBED", "https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toMatchObject({
      renderer: "embed-iframe",
      url: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    });
    expect(resolveMedia("EMBED", "https://youtu.be/dQw4w9WgXcQ").url).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(resolveMedia("EMBED", "https://player.vimeo.com/video/123456").url).toBe("https://player.vimeo.com/video/123456");
    expect(resolveMedia("EMBED", "https://evil.example/embed").renderer).toBe("unsupported");
    expect(resolveMedia("EMBED", "https://www.youtube.com/watch?v=../../evil").renderer).toBe("unsupported");
    expect(resolveMedia("VIDEO", "javascript:alert(1)").renderer).toBe("unsupported");
  });

  it("sanitizes download filenames", () => {
    expect(safeDownloadFilename('../../"Quarterly\tnotes".pdf')).toBe("Quarterly notes pdf");
    expect(safeDownloadFilename("")).toBe("course-resource");
  });
});

describe("course resource upload validation (C4)", () => {
  it("accepts valid PDF, PNG and UTF-8 text by magic bytes", () => {
    expect(validateCourseResourceUpload(new TextEncoder().encode("%PDF-1.7\n"), "application/pdf")).toMatchObject({ ok: true });
    expect(validateCourseResourceUpload(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]), "image/png")).toMatchObject({ ok: true });
    expect(validateCourseResourceUpload(new TextEncoder().encode("Lesson notes"), "text/plain")).toMatchObject({ ok: true });
  });

  it("rejects misdeclared types, scripts and oversized files", () => {
    expect(validateCourseResourceUpload(new TextEncoder().encode("<script>alert(1)</script>"), "application/pdf").ok).toBe(false);
    expect(validateCourseResourceUpload(new TextEncoder().encode("MZ\x90\x00"), "application/pdf").ok).toBe(false);
    expect(validateCourseResourceUpload(new Uint8Array(11 * 1024 * 1024), "application/pdf").ok).toBe(false);
    expect(validateCourseResourceUpload(new TextEncoder().encode("notes"), "application/x-msdownload").ok).toBe(false);
  });
});
