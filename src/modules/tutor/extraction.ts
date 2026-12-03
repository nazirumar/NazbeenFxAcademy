import "server-only";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";

/**
 * Knowledge text extraction + chunking (Phase 09 RAG pipeline).
 *
 * Supported formats: TXT, Markdown, HTML (tags stripped), and standard PDFs
 * (uncompressed and Flate-compressed text streams via node:zlib; encrypted
 * or exotic PDFs fail gracefully with an error). No external parser
 * dependency is added — extraction is deliberately conservative and every
 * failure surfaces as a FAILED processing status, never silent corruption.
 */

export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024; // 8 MB
export const CHUNK_TARGET_CHARS = 900;
export const CHUNK_OVERLAP_CHARS = 150;
export const MAX_CHUNKS_PER_SOURCE = 400;

export type ExtractionResult =
  | { ok: true; text: string; textHash: string }
  | { ok: false; error: string };

const TEXT_LIKE_MIME = new Set(["text/plain", "text/markdown", "text/html"]);

/** Validates and extracts text from an uploaded document. */
export function extractDocumentText(
  bytes: Uint8Array,
  mimeType: string,
  fileName: string,
): ExtractionResult {
  if (bytes.byteLength === 0) return { ok: false, error: "The document is empty." };
  if (bytes.byteLength > MAX_DOCUMENT_BYTES) return { ok: false, error: "Documents are limited to 8 MB." };

  const lowerName = fileName.toLowerCase();
  const looksPdf = mimeType === "application/pdf" || lowerName.endsWith(".pdf");
  // Magic-byte check: PDFs must really be PDFs (declared type can lie).
  if (looksPdf || bytes[0] === 0x25) {
    const header = Buffer.from(bytes.slice(0, 5)).toString("latin1");
    if (header !== "%PDF-") return { ok: false, error: "The file content is not a valid PDF." };
    if (!TEXT_LIKE_MIME.has(mimeType)) {
      const extracted = extractPdfText(bytes);
      if (!extracted.ok) return extracted;
      if (extracted.text.trim().length < 20) {
        return { ok: false, error: "No extractable text found in the PDF (it may be scanned images or encrypted)." };
      }
      return { ok: true, text: extracted.text, textHash: sha256(extracted.text) };
    }
  }
  if (!TEXT_LIKE_MIME.has(mimeType) && !/\.(txt|md|markdown|html?)$/.test(lowerName)) {
    return { ok: false, error: "Supported formats: TXT, Markdown, HTML and PDF." };
  }
  const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  // Binary heuristic: too many control characters means this is not text.
  const controlRatio = [...decoded].filter((ch) => {
    const code = ch.charCodeAt(0);
    return code < 9 || (code > 13 && code < 32);
  }).length / Math.max(decoded.length, 1);
  if (controlRatio > 0.05) return { ok: false, error: "The file does not look like a text document." };
  const text = mimeType === "text/html" || /\.html?$/.test(lowerName) ? stripHtml(decoded) : decoded;
  if (text.trim().length < 20) return { ok: false, error: "The document has too little text to index." };
  return { ok: true, text, textHash: sha256(text) };
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 32);
}

/** Strips tags/scripts/styles and decodes a few common entities. */
export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n");
}

/**
 * Minimal, conservative PDF text extraction: walks stream objects, inflates
 * FlateDecode streams, and pulls text-showing operators (Tj/TJ) between
 * BT…ET blocks. Unsupported PDFs return a failure instead of garbage.
 */
export function extractPdfText(bytes: Uint8Array): ExtractionResult {
  const raw = Buffer.from(bytes).toString("latin1");
  const out: string[] = [];
  const streamPattern = /stream\r?\n?/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(raw)) !== null) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end === -1) break;
    const streamBytes = Buffer.from(bytes.slice(start, end));
    let decoded: string | null = null;
    if (raw.slice(Math.max(0, match.index - 400), match.index).includes("FlateDecode")) {
      try {
        decoded = inflateSync(streamBytes).toString("latin1");
      } catch {
        decoded = null; // unsupported compression → try raw below
      }
    }
    const text = decoded ?? streamBytes.toString("latin1");
    if (text.includes("BT") && (text.includes("Tj") || text.includes("TJ"))) {
      out.push(pdfContentStreamToText(text));
    }
  }
  const result = out.join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (result.length < 20) return { ok: false, error: "The PDF uses an unsupported encoding — no text could be extracted." };
  return { ok: true, text: result, textHash: sha256(result) };
}

function pdfContentStreamToText(content: string): string {
  const parts: string[] = [];
  const tokenPattern = /\((?:\\.|[^\\)])*\)\s*Tj|\[(?:[^\]]*)\]\s*TJ|T\*|Td|TD/g;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(content)) !== null) {
    const token = match[0];
    if (token.endsWith("Tj") || token.endsWith("TJ")) {
      const strings = token.match(/\((?:\\.|[^\\)])*\)/g) ?? [];
      for (const stringToken of strings) {
        parts.push(unescapePdfString(stringToken.slice(1, -1)));
      }
      parts.push(" ");
    } else {
      parts.push("\n");
    }
  }
  return parts.join("").replace(/ \n/g, "\n");
}

function unescapePdfString(body: string): string {
  return body
    .replace(/\\([nrtbf()\\])/g, (_, ch: string) => {
      const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
      return map[ch] ?? ch;
    })
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

/**
 * Normalizes extracted text for indexing: collapses whitespace, strips
 * control characters, trims oversized lines. The original wording is kept —
 * no stemming here (Postgres FTS handles linguistic matching).
 */
export function normalizeText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface DocumentChunk {
  ordinal: number;
  sectionTitle: string | null;
  content: string;
  contentHash: string;
}

/**
 * Splits normalized text into overlapping chunks, tracking the most recent
 * heading (Markdown #/##/### or ALL-CAPS short lines) as the section title.
 */
export function chunkText(text: string, target = CHUNK_TARGET_CHARS, overlap = CHUNK_OVERLAP_CHARS): DocumentChunk[] {
  const normalized = normalizeText(text);
  if (normalized.length === 0) return [];
  const paragraphs = normalized.split(/\n\n+/);
  const chunks: { content: string; section: string | null }[] = [];
  let currentSection: string | null = null;
  let buffer = "";
  const flush = () => {
    if (buffer.trim().length > 0) chunks.push({ content: buffer.trim(), section: currentSection });
    buffer = "";
  };
  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    const headingMatch = trimmed.match(/^(#{1,3}\s+(.+)|([A-Z][A-Z \-]{6,60}))$/);
    if (headingMatch) {
      flush();
      currentSection = (headingMatch[2] ?? headingMatch[3] ?? "").trim();
      continue;
    }
    let working = trimmed;
    while (working.length > target * 2) {
      // Very long single paragraph: split at a sentence boundary near target.
      const cutPoint = working.lastIndexOf(". ", target);
      const slice = working.slice(0, cutPoint > target / 2 ? cutPoint + 1 : target);
      buffer = buffer ? `${buffer}\n\n${slice}` : slice;
      flush();
      working = working.slice(slice.length - overlap);
    }
    if ((buffer + "\n\n" + working).length > target) {
      flush();
    }
    buffer = buffer ? `${buffer}\n\n${working}` : working;
    if (buffer.length >= target) flush();
  }
  flush();

  return chunks.slice(0, MAX_CHUNKS_PER_SOURCE).map((chunk, index) => ({
    ordinal: index,
    sectionTitle: chunk.section,
    content: chunk.content,
    contentHash: sha256(chunk.content),
  }));
}
