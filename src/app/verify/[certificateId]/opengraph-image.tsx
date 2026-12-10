import { ImageResponse } from "next/og";
import { getAppBaseUrl } from "@/lib/app-url";
import { getCertificateByVerificationId } from "@/modules/courses/queries";

export const runtime = "nodejs";
export const alt = "Nazbeen Academy certificate";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

/**
 * Social preview for a shared certificate link. It shows the same facts as the
 * public verification page — never more — with the education disclaimer.
 */
export default async function CertificateOpenGraphImage({
  params,
}: {
  params: Promise<{ certificateId: string }>;
}) {
  const { certificateId } = await params;
  const certificate = await getCertificateByVerificationId(certificateId.toUpperCase());
  const revoked = Boolean(certificate?.revokedAt);
  let host = "the Nazbeen Academy site";
  try {
    host = new URL(getAppBaseUrl()).host;
  } catch {
    // Fall back to the descriptive label when no public origin is configured.
  }

  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        backgroundColor: "#0b0d10",
        color: "#f3f5f7",
        padding: "58px 72px",
        border: "10px solid #147d58",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 26,
          letterSpacing: 6,
          color: "#65d6ac",
          fontWeight: 700,
        }}
      >
        <span>NAZBEEN ACADEMY</span>
        <span style={{ fontSize: 20, letterSpacing: 2, color: revoked ? "#f87171" : "#8b98a5" }}>
          {revoked ? "REVOKED" : "VERIFIED CERTIFICATE"}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <div style={{ fontSize: 26, color: "#8b98a5", marginBottom: 10 }}>
          Certificate of completion
        </div>
        <div
          style={{
            fontSize: certificate && certificate.courseTitle.length > 46 ? 54 : 66,
            fontWeight: 700,
            lineHeight: 1.12,
            maxWidth: 980,
            color: revoked ? "#f87171" : "#ffffff",
          }}
        >
          {certificate?.courseTitle ?? "Certificate not found"}
        </div>
        {certificate ? (
          <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 28 }}>
            <span style={{ fontSize: 28, color: "#8b98a5" }}>Awarded to</span>
            <span style={{ fontSize: 40, fontWeight: 600, color: "#65d6ac" }}>
              {certificate.studentName}
            </span>
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          borderTop: "1px solid #28313b",
          paddingTop: 22,
          fontSize: 20,
          color: "#8b98a5",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span>
            {certificate
              ? `${dateFormatter.format(certificate.issuedAt)} · ${certificate.verificationId}`
              : "Check the verification ID"}
          </span>
          <span style={{ fontSize: 17 }}>
            Education only — not a licence or a performance guarantee.
          </span>
        </div>
        <span style={{ color: "#65d6ac", fontWeight: 600 }}>{host}/verify</span>
      </div>
    </div>,
    size,
  );
}
