import { PageHeader } from "@/components/shared/page-header";
import { requireMinimumRole } from "@/lib/authorization";
import { getCourseQuality } from "@/modules/admin/metrics";

export const metadata = { title: "Course quality — Admin" };

export default async function AdminCourseQualityPage() {
  const admin = await requireMinimumRole("ADMIN", "/admin/courses/quality");
  const result = await getCourseQuality(admin);
  if (!result.ok) return <div className="p-8 text-sm text-muted-foreground">{result.message}</div>;
  const { issues, checked } = result.data;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Course quality monitor"
        description={`${checked} course(s) checked. This is a structural report — it never modifies content and never labels a course "poor" from low enrollment alone; completion signals appear only with ≥10 enrollments.`}
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Content", href: "/admin/content" }, { label: "Quality" }]}
      />
      {issues.length === 0 ? (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">No structural issues found — every course has descriptions, an instructor and lessons.</p>
      ) : (
        <ul className="space-y-2">
          {issues.map((issue) => (
            <li key={issue.courseId} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{issue.courseTitle}</span>
                <span className="text-xs text-muted-foreground">{issue.status.toLowerCase().replaceAll("_", " ")}</span>
              </div>
              <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                {issue.issues.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
