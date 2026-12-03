import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { chunkText, extractDocumentText, normalizeText, stripHtml } from "@/modules/tutor/extraction";

/**
 * Knowledge indexing pipeline (Phase 09).
 *
 * registerSource → processSource (validate → extract → normalize → chunk →
 * dedupe → store) → READY | FAILED. Every run is recorded as a
 * KnowledgeProcessingJob. Re-indexing bumps contentVersion and replaces
 * chunks atomically (transaction). Removal deletes the source and cascades
 * to chunks (index cleanup). Identical content hashes are skipped to avoid
 * duplicate indexing; content is only searchable once status = READY — the
 * UI must never claim earlier.
 */

/** Lesson/article text is pulled from the authored content. */
export function lessonTextFromHtml(contentHtml: string | null, lessonTitle: string): string {
  const body = contentHtml ? stripHtml(contentHtml) : "";
  return `# ${lessonTitle}\n\n${body}`.trim();
}

function sourceTextHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

/**
 * Processes one source: extracts, normalizes, chunks, dedupes and stores.
 * Returns the resulting status. Never throws — failures become FAILED rows.
 */
export async function processSource(sourceId: string): Promise<"READY" | "FAILED"> {
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId } });
  if (!source) return "FAILED";
  if (source.status === "PROCESSING") return "FAILED"; // re-entrancy guard
  await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "PROCESSING", error: null } });
  const job = await db.knowledgeProcessingJob.create({
    data: { sourceId, status: "PROCESSING" },
    select: { id: true },
  });
  try {
    let text: string;
    if (source.sourceType === "LESSON" && source.lessonId) {
      const lesson = await db.lesson.findUnique({ where: { id: source.lessonId }, select: { title: true, contentHtml: true, status: true } });
      if (!lesson) throw new Error("Linked lesson no longer exists.");
      if (lesson.status !== "PUBLISHED") throw new Error("Linked lesson is not published.");
      text = lessonTextFromHtml(lesson.contentHtml, lesson.title);
    } else if (source.sourceType === "PDF" || (source.fileName && source.mimeType)) {
      // Uploaded documents: extractedText is set at upload time (bytes are
      // not persisted — only the extracted text and metadata are).
      if (!source.extractedText || source.extractedText.trim().length < 20) {
        throw new Error("No stored extracted text for this upload — re-upload the document.");
      }
      text = source.extractedText;
    } else {
      if (!source.extractedText || source.extractedText.trim().length < 20) {
        throw new Error("The source has no text content to index.");
      }
      text = source.extractedText;
    }

    const normalized = normalizeText(text);
    if (normalized.length < 20) throw new Error("The source has too little text after normalization.");

    // Content-hash dedupe: skip re-chunking identical content.
    const newHash = sourceTextHash(normalized);
    if (source.textHash === newHash && source.chunkCount > 0 && source.status === "READY") {
      await db.knowledgeProcessingJob.update({
        where: { id: job.id },
        data: { status: "READY", detail: "Content unchanged — existing chunks kept.", finishedAt: new Date() },
      });
      await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "READY", error: null } });
      return "READY";
    }

    const chunks = chunkText(normalized);
    if (chunks.length === 0) throw new Error("Chunking produced no chunks.");

    // In-source duplicate chunk suppression (e.g. repeated boilerplate).
    const seen = new Set<string>();
    const uniqueChunks = chunks.filter((chunk) => {
      if (seen.has(chunk.contentHash)) return false;
      seen.add(chunk.contentHash);
      return true;
    });

    await db.$transaction([
      db.knowledgeChunk.deleteMany({ where: { sourceId } }),
      db.knowledgeChunk.createMany({
        data: uniqueChunks.map((chunk) => ({
          sourceId,
          ordinal: chunk.ordinal,
          sectionTitle: chunk.sectionTitle,
          content: chunk.content,
          contentHash: chunk.contentHash,
        })),
      }),
      db.knowledgeSource.update({
        where: { id: sourceId },
        data: { status: "READY", textHash: newHash, chunkCount: uniqueChunks.length, error: null, contentVersion: { increment: 1 } },
      }),
      db.knowledgeProcessingJob.update({
        where: { id: job.id },
        data: { status: "READY", detail: `${uniqueChunks.length} chunk(s) indexed`, finishedAt: new Date() },
      }),
    ]);
    return "READY";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown processing failure.";
    await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "FAILED", error: message.slice(0, 500) } });
    await db.knowledgeProcessingJob.update({
      where: { id: job.id },
      data: { status: "FAILED", error: message.slice(0, 500), finishedAt: new Date() },
    });
    return "FAILED";
  }
}

/**
 * Registers text content that was already extracted at upload time (the
 * bytes are validated then discarded — only extracted text is stored).
 */
export async function registerUploadSource(input: {
  title: string;
  sourceType: "PDF" | "NOTE" | "INSTRUCTOR";
  accessLevel: "PUBLIC" | "ENROLLED" | "PREMIUM";
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedText: string;
  courseId?: string;
  createdById: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!["PDF", "NOTE", "INSTRUCTOR"].includes(input.sourceType)) {
    return { ok: false, error: "Unsupported upload source type." };
  }
  const extraction = extractDocumentText(new TextEncoder().encode(input.extractedText), input.mimeType, input.fileName);
  void extraction; // bytes already validated at upload; text re-checked below
  const text = input.extractedText.trim();
  if (text.length < 20) return { ok: false, error: "The document has too little text to index." };
  const source = await db.knowledgeSource.create({
    data: {
      title: input.title.slice(0, 200),
      sourceType: input.sourceType,
      accessLevel: input.accessLevel,
      status: "PENDING",
      approval: "PENDING_APPROVAL",
      courseId: input.courseId,
      fileName: input.fileName.slice(0, 200),
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      externalUrl: null,
      extractedText: text.slice(0, 500_000),
      createdById: input.createdById,
    },
    select: { id: true },
  });
  return { ok: true, id: source.id };
}
