import Link from "next/link";
import { Award, ShieldOff, Stamp } from "lucide-react";
import { PrintButton } from "@/components/courses/print-button";
import { getCertificateByVerificationId } from "@/modules/courses/queries";

export const metadata = { title: "Certificate verification — Nazbeen Academy" };

/**
 * Public certificate verification — no authentication required, only the
 * unguessable verification id. Revoked certificates show their status and
 * reason instead of a printable document.
 */
export default async function VerifyCertificatePage(
  props: PageProps<"/verify/[certificateId]">,
) {
  const { certificateId } = await props.params;
  const certificate = await getCertificateByVerificationId(certificateId.toUpperCase());
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "long" });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground">
          <Stamp className="size-4" aria-hidden="true" />
          Nazbeen Academy
        </Link>
        <Link href="/academy" className="text-sm font-medium text-primary underline-offset-4 hover:underline">
          Course catalog
        </Link>
      </div>

      {certificate ? (
        <article className="rounded-2xl border border-border bg-card p-8 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Certificate of completion
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Verification ID <span className="font-mono text-foreground">{certificate.verificationId}</span>
              </p>
            </div>
            {certificate.revokedAt ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/15 px-3 py-1 text-xs font-medium text-destructive ring-1 ring-destructive/30">
                <ShieldOff className="size-3.5" aria-hidden="true" /> Revoked
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success ring-1 ring-success/30">
                <Award className="size-3.5" aria-hidden="true" /> Valid
              </span>
            )}
          </div>

          {certificate.revokedAt ? (
            <div className="border-b border-border py-5">
              <p className="text-sm text-destructive">
                This certificate was revoked on {dateFormatter.format(certificate.revokedAt)} —{" "}
                {certificate.revokedReason ?? "revoked by the platform"}.
              </p>
            </div>
          ) : (
            <div id="printable" className="space-y-6 py-8 text-center print:p-0">
              <p className="text-sm uppercase tracking-widest text-muted-foreground">This certifies that</p>
              <p className="text-3xl font-semibold text-foreground print:text-2xl">{certificate.studentName}</p>
              <p className="text-sm text-muted-foreground">successfully completed the course</p>
              <p className="text-2xl font-semibold text-primary print:text-xl">{certificate.courseTitle}</p>
              <p className="text-sm text-muted-foreground">
                on {dateFormatter.format(certificate.issuedAt)}
                {certificate.finalScore !== null ? ` · final assessment score ${Math.round(certificate.finalScore)}%` : ""}
              </p>
              <p className="mx-auto max-w-md text-xs text-muted-foreground">
                Nazbeen Academy provides education only. This certificate confirms completion of the
                listed curriculum — it is not a professional licence, an accreditation, or any claim
                or guarantee of trading performance or profitability.
              </p>
              <div className="print:hidden">
                <PrintButton />
                <p className="mt-2 text-xs text-muted-foreground">Or use Ctrl/Cmd + P to save this page as a PDF.</p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground print:hidden">
            <span>
              Verify manually at <span className="font-mono text-foreground">/verify/{certificate.verificationId}</span>
            </span>
            <span>Issuer: Nazbeen Academy — Learn the market. Master your process.</span>
          </div>
        </article>
      ) : (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-8 text-center">
          <p className="text-sm font-semibold text-destructive">Certificate not found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Check the verification ID — it is printed on every certificate (format NA-XXXX-XXXX-XXXX).
          </p>
        </div>
      )}
    </div>
  );
}

function VerifyFooter() {
  return (
    <p className="text-xs text-muted-foreground">
      Use your browser&apos;s print dialog (Ctrl/Cmd + P) to save this page as a PDF.
    </p>
  );
}

// `db` import used for potential future issuer details.

