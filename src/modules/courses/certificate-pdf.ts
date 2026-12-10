import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import { getAppBaseUrl } from "@/lib/app-url";

/**
 * Server-rendered certificate PDF.
 *
 * The public verification page already works as a printed document. This module
 * produces a real, self-contained PDF instead: it embeds the Inter font (so
 * names outside plain ASCII render correctly) and a QR code that opens the
 * public verification page. Revoked certificates are refused by the route
 * before this module runs — a withdrawn certificate must not produce a
 * valid-looking document.
 */

export interface CertificatePdfData {
  verificationId: string;
  studentName: string;
  courseTitle: string;
  issuedAt: Date;
  finalScore: number | null;
}

const PAGE_WIDTH = 841.89; // A4 landscape, points
const PAGE_HEIGHT = 595.28;
const FONT_DIR = path.join(process.cwd(), "src", "assets", "fonts");

const COLORS = {
  paper: rgb(0.984, 0.976, 0.96),
  ink: rgb(0.067, 0.094, 0.125),
  muted: rgb(0.357, 0.4, 0.447),
  primary: rgb(0.078, 0.49, 0.345),
} as const;

interface LoadedFont {
  bytes: Buffer;
  /** Unicode code points the font can actually draw. */
  supported: Set<number>;
}

const fontCache = new Map<string, Promise<LoadedFont>>();

function loadFont(fileName: string): Promise<LoadedFont> {
  const cached = fontCache.get(fileName);
  if (cached) return cached;
  const loading = readFile(path.join(FONT_DIR, fileName)).then((bytes) => ({
    bytes,
    supported: new Set(fontkit.create(bytes).characterSet),
  }));
  fontCache.set(fileName, loading);
  return loading;
}

/**
 * Replaces characters the embedded font cannot draw. Inter covers Latin,
 * Greek, Cyrillic and common currency symbols; CJK and Arabic scripts are
 * outside its glyph set (and pdf-lib does no complex-script shaping).
 */
function safeText(text: string, supported: Set<number>): string {
  return Array.from(text.normalize("NFC"))
    .map((char) => (char === "\n" || char === "\r" || char === "\t" ? " " : char))
    .map((char) => (supported.has(char.codePointAt(0) ?? 0) ? char : "?"))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function fitSize(
  font: PDFFont,
  text: string,
  maxWidth: number,
  start: number,
  min: number,
): number {
  let size = start;
  while (size > min && font.widthOfTextAtSize(text, size) > maxWidth) size -= 1;
  return size;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  if (!text) return [];
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

function drawCentered(
  page: PDFPage,
  text: string,
  font: PDFFont,
  size: number,
  y: number,
  color = COLORS.ink,
): void {
  const width = font.widthOfTextAtSize(text, size);
  page.drawText(text, { x: (PAGE_WIDTH - width) / 2, y, size, font, color });
}

export async function renderCertificatePdf(data: CertificatePdfData): Promise<Uint8Array> {
  const [regular, semibold] = await Promise.all([
    loadFont("Inter_400Regular.ttf"),
    loadFont("Inter_600SemiBold.ttf"),
  ]);
  const clean = (text: string) => safeText(text, regular.supported);

  const studentName = clean(data.studentName) || "Nazbeen Academy student";
  const courseTitle = clean(data.courseTitle) || "Course";
  const verificationId = data.verificationId.toUpperCase();
  const verifyUrl = `${getAppBaseUrl()}/verify/${verificationId}`;
  const issuedOn = new Intl.DateTimeFormat("en", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(data.issuedAt);

  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  // Inter ships variable-font glyph data that fontkit's subsetter mangles
  // (outlines become invalid), so embed the full faces instead of subsets.
  const body = await pdf.embedFont(regular.bytes, { subset: false });
  const strong = await pdf.embedFont(semibold.bytes, { subset: false });

  pdf.setTitle(`Certificate of completion — ${courseTitle}`);
  pdf.setAuthor("Nazbeen Academy");
  pdf.setSubject(`Certificate of completion for ${studentName}`);
  pdf.setCreator("Nazbeen Academy");
  pdf.setProducer("Nazbeen Academy");
  pdf.setCreationDate(data.issuedAt);
  pdf.setModificationDate(new Date());

  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  page.drawRectangle({ x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT, color: COLORS.paper });

  // Double frame, brand green.
  page.drawRectangle({
    x: 34,
    y: 34,
    width: PAGE_WIDTH - 68,
    height: PAGE_HEIGHT - 68,
    borderColor: COLORS.primary,
    borderWidth: 2.2,
  });
  page.drawRectangle({
    x: 42,
    y: 42,
    width: PAGE_WIDTH - 84,
    height: PAGE_HEIGHT - 84,
    borderColor: COLORS.primary,
    borderWidth: 0.7,
    borderOpacity: 0.45,
  });

  drawCentered(page, "NAZBEEN ACADEMY", strong, 10.5, PAGE_HEIGHT - 78, COLORS.primary);
  drawCentered(page, "CERTIFICATE OF COMPLETION", strong, 27, PAGE_HEIGHT - 125);
  page.drawRectangle({
    x: PAGE_WIDTH / 2 - 60,
    y: PAGE_HEIGHT - 143,
    width: 120,
    height: 1.6,
    color: COLORS.primary,
  });

  drawCentered(page, "This certifies that", body, 11, PAGE_HEIGHT - 178, COLORS.muted);

  const nameSize = fitSize(strong, studentName, PAGE_WIDTH - 220, 40, 20);
  drawCentered(page, studentName, strong, nameSize, PAGE_HEIGHT - 222);
  const nameWidth = strong.widthOfTextAtSize(studentName, nameSize);
  page.drawRectangle({
    x: (PAGE_WIDTH - Math.min(nameWidth + 60, PAGE_WIDTH - 200)) / 2,
    y: PAGE_HEIGHT - 234,
    width: Math.min(nameWidth + 60, PAGE_WIDTH - 200),
    height: 1,
    color: COLORS.primary,
    opacity: 0.4,
  });

  drawCentered(
    page,
    "has successfully completed the course",
    body,
    11,
    PAGE_HEIGHT - 262,
    COLORS.muted,
  );

  const titleMaxWidth = PAGE_WIDTH - 220;
  let titleSize = fitSize(strong, courseTitle, titleMaxWidth, 24, 15);
  let titleLines = wrapText(courseTitle, strong, titleSize, titleMaxWidth);
  while (titleLines.length > 2 && titleSize > 15) {
    titleSize -= 1;
    titleLines = wrapText(courseTitle, strong, titleSize, titleMaxWidth);
  }
  titleLines.slice(0, 2).forEach((line, index) => {
    drawCentered(
      page,
      line,
      strong,
      titleSize,
      PAGE_HEIGHT - 302 - index * (titleSize + 6),
      COLORS.primary,
    );
  });

  const detailParts = [`Issued ${issuedOn}`];
  if (data.finalScore !== null) {
    detailParts.push(`Final assessment score ${Math.round(data.finalScore)}%`);
  }
  drawCentered(page, detailParts.join("  ·  "), body, 10.5, PAGE_HEIGHT - 360, COLORS.muted);

  const disclaimer =
    "This certificate confirms completion of the listed Nazbeen Academy curriculum. It is not a professional licence, an accreditation, or any claim or guarantee of trading performance or profitability.";
  const disclaimerSize = 8.5;
  const disclaimerWidth = PAGE_WIDTH - 230;
  const disclaimerLines = wrapText(disclaimer, body, disclaimerSize, disclaimerWidth);
  disclaimerLines.forEach((line, index) => {
    drawCentered(page, line, body, disclaimerSize, PAGE_HEIGHT - 415 - index * 12, COLORS.muted);
  });

  // Bottom-left verification details.
  page.drawText("VERIFICATION ID", {
    x: 72,
    y: 122,
    size: 7,
    font: strong,
    color: COLORS.muted,
  });
  page.drawText(verificationId, { x: 72, y: 104, size: 11, font: strong, color: COLORS.ink });
  page.drawText(verifyUrl, { x: 72, y: 86, size: 8, font: body, color: COLORS.muted });
  page.drawText("Issuer: Nazbeen Academy — Learn the market. Master your process.", {
    x: 72,
    y: 62,
    size: 7.5,
    font: body,
    color: COLORS.muted,
  });

  // QR code to the public verification page.
  const qrPng = await QRCode.toBuffer(verifyUrl, {
    type: "png",
    width: 320,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#111820", light: "#ffffff" },
  });
  const qr = await pdf.embedPng(qrPng);
  const qrSize = 78;
  const qrX = PAGE_WIDTH - 94 - qrSize;
  page.drawImage(qr, { x: qrX, y: 54, width: qrSize, height: qrSize });
  const qrCaption = "Scan to verify";
  const qrCaptionWidth = body.widthOfTextAtSize(qrCaption, 7.5);
  page.drawText(qrCaption, {
    x: qrX + (qrSize - qrCaptionWidth) / 2,
    y: 138,
    size: 7.5,
    font: body,
    color: COLORS.muted,
  });

  return pdf.save();
}
