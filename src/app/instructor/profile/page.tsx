import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/shared/page-header";
import { db } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/authorization";

export const metadata = { title: "My instructor profile" };

export default async function InstructorProfilePage() {
  const user = await requireAuthenticatedUser("/instructor/profile");
  const profile = await db.instructorProfile.findUnique({ where: { userId: user.id } });
  if (!profile) {
    return (
      <div className="space-y-4">
        <PageHeader title="My profile" crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Profile" }]} />
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
          Your instructor profile is provisioned when your application is approved. Track it at /dashboard/teaching/apply.
        </p>
      </div>
    );
  }
  const links = (profile.links as { portfolio?: string | null; website?: string | null; sample?: string | null } | null) ?? {};
  return (
    <div className="space-y-6">
      <PageHeader
        title="My instructor profile"
        description="Only permitted fields are editable; verification and approved credentials are managed by administrators."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Profile" }]}
        actions={
          <form
            action={async (formData: FormData) => {
              "use server";
              const { setProfileStatusAction } = await import("@/modules/instructors/actions");
              const status = String(formData.get("status"));
              const result = await setProfileStatusAction({ profileId: profile.id, status: status as "PUBLISHED" });
              if (!result.ok) throw new Error(result.error.message);
            }}
          >
            <input type="hidden" name="status" value={profile.status === "PUBLISHED" ? "UNPUBLISHED" : "PUBLISHED"} />
            <Button type="submit" size="sm" variant="outline">{profile.status === "PUBLISHED" ? "Unpublish" : "Publish"}</Button>
          </form>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={profile.status === "PUBLISHED" ? "default" : "outline"} className="font-normal">{profile.status.toLowerCase()}</Badge>
        {profile.verified ? <Badge className="font-normal">Verified by the academy</Badge> : <Badge variant="outline" className="font-normal">Not verified</Badge>}
        <Badge variant="secondary" className="font-normal">/{profile.slug}</Badge>
        <Badge variant="outline" className="font-normal">Visibility: {profile.visibility.toLowerCase()}</Badge>
      </div>
      {profile.verificationNote ? <p className="rounded-lg border border-border bg-secondary/40 p-2 text-xs text-muted-foreground">Verification note: {profile.verificationNote}</p> : null}
      <form
        className="grid gap-3 rounded-xl border border-border bg-surface p-4 sm:grid-cols-2"
        action={async (formData: FormData) => {
          "use server";
          const { updateProfileAction } = await import("@/modules/instructors/actions");
          const result = await updateProfileAction(formData);
          if (!result.ok) throw new Error(result.error.message);
        }}
      >
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="headline">Headline</Label><Input id="headline" name="headline" defaultValue={profile.headline ?? ""} /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="biography">Biography (min 50 chars)</Label><textarea id="biography" name="biography" required rows={5} defaultValue={profile.biography} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" /></div>
        <div className="space-y-1"><Label htmlFor="expertise">Expertise (comma-separated)</Label><Input id="expertise" name="expertise" defaultValue={profile.expertise.join(", ")} /></div>
        <div className="space-y-1"><Label htmlFor="teachingSubjects">Teaching subjects</Label><Input id="teachingSubjects" name="teachingSubjects" defaultValue={profile.teachingSubjects.join(", ")} /></div>
        <div className="space-y-1 sm:col-span-2"><Label htmlFor="experienceNote">Experience description</Label><Input id="experienceNote" name="experienceNote" defaultValue={profile.experienceNote ?? ""} /></div>
        <div className="space-y-1"><Label htmlFor="portfolioUrl">Portfolio</Label><Input id="portfolioUrl" name="portfolioUrl" defaultValue={links.portfolio ?? ""} /></div>
        <div className="space-y-1"><Label htmlFor="websiteUrl">Website</Label><Input id="websiteUrl" name="websiteUrl" defaultValue={links.website ?? ""} /></div>
        <div className="space-y-1"><Label htmlFor="sampleUrl">Sample material</Label><Input id="sampleUrl" name="sampleUrl" defaultValue={links.sample ?? ""} /></div>
        <div className="space-y-1"><Label htmlFor="contactPreference">Public contact preference</Label>
          <select id="contactPreference" name="contactPreference" defaultValue={profile.contactPreference} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
            <option value="NONE">No public contact</option>
            <option value="PLATFORM_MESSAGES">Platform messages</option>
            <option value="EXTERNAL_LINK">External links only</option>
          </select>
        </div>
        <div className="sm:col-span-2"><Button type="submit" size="sm">Save profile</Button></div>
      </form>
      <p className="text-xs text-muted-foreground">
        Qualifications and certifications shown publicly are the approved set maintained by administrators — personal email, phone and address are never published.
      </p>
    </div>
  );
}
