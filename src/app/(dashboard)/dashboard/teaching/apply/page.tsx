import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { WithdrawApplicationButton } from "@/components/instructors/admin-controls";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { myApplication } from "@/modules/instructors/applications";

export const metadata = { title: "Teach at Nazbeen — Application" };

export default async function TeachApplyPage() {
  const user = await requireAuthenticatedUser("/dashboard/teaching/apply");
  const application = await myApplication(user.id);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Teach at Nazbeen Academy"
        description="Submit an instructor application. The academy reviews every application; approval provisions your draft profile — verification is a separate admin decision."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Teaching application" }]}
      />
      {application ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-4">
          <div>
            <Badge variant={application.status === "APPROVED" ? "default" : application.status === "REJECTED" ? "destructive" : "secondary"} className="font-normal">
              {application.status.toLowerCase().replaceAll("_", " ")}
            </Badge>
            <p className="mt-1 text-xs text-muted-foreground">Last updated {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(application.updatedAt)}</p>
            {application.requestedInfo ? <p className="mt-1 text-sm text-amber-300">Information requested: {application.requestedInfo}</p> : null}
            {application.decidedAt && application.status === "APPROVED" ? <p className="mt-1 text-sm text-primary">Approved — continue at /instructor/profile to publish your profile.</p> : null}
          </div>
          {["APPLIED", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED", "DRAFT"].includes(application.status) && application.status !== "DRAFT" ? (
            <WithdrawApplicationButton applicationId={application.id} />
          ) : null}
        </div>
      ) : null}
      {!application || ["DRAFT", "MORE_INFORMATION_REQUIRED", "WITHDRAWN", "REJECTED"].includes(application.status) ? (
        <form
          className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2"
          action={async (formData: FormData) => {
            "use server";
            const { saveApplicationAction } = await import("@/modules/instructors/actions");
            const result = await saveApplicationAction(formData);
            if (!result.ok) throw new Error(result.error.message);
          }}
        >
          <div className="space-y-1"><Label htmlFor="fullName">Full name</Label><Input id="fullName" name="fullName" required defaultValue={application?.id ? "" : ""} /></div>
          <div className="space-y-1"><Label htmlFor="displayName">Preferred display name</Label><Input id="displayName" name="displayName" required /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="biography">Professional biography (min 50 chars)</Label><textarea id="biography" name="biography" required rows={4} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="forexExperience">Forex teaching experience (min 20 chars)</Label><textarea id="forexExperience" name="forexExperience" required rows={3} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
          <div className="space-y-1"><Label htmlFor="expertise">Areas of expertise (comma-separated)</Label><Input id="expertise" name="expertise" required /></div>
          <div className="space-y-1"><Label htmlFor="qualifications">Educational qualifications</Label><Input id="qualifications" name="qualifications" required /></div>
          <div className="space-y-1"><Label htmlFor="certifications">Certifications (optional)</Label><Input id="certifications" name="certifications" /></div>
          <div className="space-y-1"><Label htmlFor="teachingYears">Years teaching</Label><Input id="teachingYears" name="teachingYears" type="number" min={0} max={60} /></div>
          <div className="space-y-1"><Label htmlFor="portfolioUrl">Portfolio URL</Label><Input id="portfolioUrl" name="portfolioUrl" type="url" placeholder="https://" /></div>
          <div className="space-y-1"><Label htmlFor="websiteUrl">Website / professional links</Label><Input id="websiteUrl" name="websiteUrl" type="url" placeholder="https://" /></div>
          <div className="space-y-1"><Label htmlFor="sampleUrl">Sample educational material URL</Label><Input id="sampleUrl" name="sampleUrl" type="url" placeholder="https://" /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="availability">Teaching availability summary</Label><Input id="availability" name="availability" /></div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" name="submit" value="0" variant="outline" size="sm">Save draft</Button>
            <Button type="submit" name="submit" value="1" size="sm">Submit application</Button>
          </div>
        </form>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
          Your application is {application.status.toLowerCase().replaceAll("_", " ")} — the academy will notify you of any update.
        </p>
      )}
    </div>
  );
}
