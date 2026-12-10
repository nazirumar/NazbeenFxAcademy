import Link from "next/link";
import { Award, Download, ShieldOff } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { getUserCertificates } from "@/modules/courses/queries";

export const metadata = { title: "Certificates — Nazbeen Academy" };

/**
 * Student certificates — real completion records only. Each carries a public
 * verification id; education completion is clearly distinguished from any
 * professional licence or trading-performance claim.
 */
export default async function CertificatesPage() {
  const user = await requireAuthenticatedUser("/dashboard/certificates");
  const certificates = await getUserCertificates(user.id);
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "long" });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Certificates"
        description="Issued automatically when a course's required lessons are complete and its required assessments are passed. Every certificate has a public verification page."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Certificates" }]}
      />

      {certificates.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center">
            <Award className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-foreground">No certificates yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Complete a course&apos;s required lessons and assessments — the certificate appears
              here automatically. Nothing is issued early.
            </p>
            <Button size="sm" className="mt-4" asChild>
              <Link href="/dashboard/learning">Go to My Learning</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {certificates.map((certificate) => (
            <Card key={certificate.id} className={certificate.revokedAt ? "opacity-70" : undefined}>
              <CardContent className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    {certificate.revokedAt ? (
                      <ShieldOff className="size-4 text-destructive" aria-hidden="true" />
                    ) : (
                      <Award className="size-4 text-primary" aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        {certificate.courseTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Issued {dateFormatter.format(certificate.issuedAt)}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant="secondary"
                    className={
                      certificate.revokedAt
                        ? "bg-destructive/15 text-destructive ring-1 ring-destructive/30"
                        : "bg-success/15 text-success ring-1 ring-success/30"
                    }
                  >
                    {certificate.revokedAt ? "revoked" : "valid"}
                  </Badge>
                </div>
                <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">Verification</dt>
                  <dd className="font-mono text-foreground">{certificate.verificationId}</dd>
                  <dt className="text-muted-foreground">Final score</dt>
                  <dd className="text-foreground">
                    {certificate.finalScore !== null
                      ? `${Math.round(certificate.finalScore)}%`
                      : "—"}
                  </dd>
                </dl>
                {certificate.revokedAt ? (
                  <p className="text-xs text-destructive">
                    Revoked {dateFormatter.format(certificate.revokedAt)} —{" "}
                    {certificate.revokedReason}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/verify/${certificate.verificationId}`}>Public verification</Link>
                  </Button>
                  {certificate.revokedAt ? null : (
                    <Button size="sm" asChild>
                      <a href={`/api/certificates/${certificate.verificationId}`}>
                        <Download className="size-3.5" aria-hidden="true" />
                        Download PDF
                      </a>
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Certificates represent completion of the educational curriculum listed on the verification
        page. They are not professional licences, trading credentials or performance guarantees.
      </p>
    </div>
  );
}
