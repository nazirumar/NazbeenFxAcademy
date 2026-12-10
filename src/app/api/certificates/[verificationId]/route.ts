import { renderCertificatePdf } from "@/modules/courses/certificate-pdf";
import { getCertificateByVerificationId } from "@/modules/courses/queries";

// pdf-lib and the embedded font files need the Node.js runtime.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Generated ids look like NA-XXXX-XXXX-XXXX, but older seeded records use
// other uppercase identifiers, so only reject clearly invalid input.
const VERIFICATION_ID_PATTERN = /^[A-Z0-9-]{3,64}$/;

function textResponse(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

/**
 * GET — a real PDF for a valid certificate. The verification id is the same
 * unguessable key the public verification page uses. Revoked certificates
 * deliberately return no document: a withdrawn certificate must not leave a
 * valid-looking PDF in circulation.
 */
export async function GET(
  _request: Request,
  props: RouteContext<"/api/certificates/[verificationId]">,
): Promise<Response> {
  const { verificationId } = await props.params;
  const id = verificationId.trim().toUpperCase();

  if (!VERIFICATION_ID_PATTERN.test(id)) {
    return textResponse("Certificate not found. Check the verification ID.", 404);
  }

  const certificate = await getCertificateByVerificationId(id);
  if (!certificate) {
    return textResponse("Certificate not found. Check the verification ID.", 404);
  }
  if (certificate.revokedAt) {
    return textResponse(
      "This certificate has been revoked, so no PDF is issued. The public verification page shows the revocation record.",
      410,
    );
  }

  const bytes = await renderCertificatePdf({
    verificationId: certificate.verificationId,
    studentName: certificate.studentName,
    courseTitle: certificate.courseTitle,
    issuedAt: certificate.issuedAt,
    finalScore: certificate.finalScore,
  });
  const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });

  return new Response(blob, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Nazbeen-Certificate-${id}.pdf"`,
      "Content-Length": String(blob.size),
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
