import { PageHeader } from "@/components/shared/page-header";
import { SpaceAdmin, type SpaceRow } from "@/components/community/space-admin";
import { db } from "@/lib/db";

/** Admin: community spaces management. */
export default async function AdminSpacesPage() {
  const spaces = await db.communitySpace.findMany({
    orderBy: [{ status: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    include: {
      _count: { select: { threads: true, follows: true } },
    },
  });
  const courses = await db.course.findMany({
    where: { status: { in: ["PUBLISHED", "DRAFT"] } },
    select: { id: true, title: true },
    orderBy: { title: "asc" },
  });

  const rows: SpaceRow[] = spaces.map((space) => ({
    id: space.id,
    slug: space.slug,
    name: space.name,
    description: space.description,
    kind: space.kind,
    courseId: space.courseId,
    posting: space.posting,
    status: space.status,
    sortOrder: space.sortOrder,
    threadCount: space._count.threads,
    followerCount: space._count.follows,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Community spaces"
        description="Create, edit, reorder, archive and configure spaces. Course-bound spaces enforce enrollment for reading and posting."
        crumbs={[{ label: "Admin", href: "/admin" }, { label: "Community", href: "/admin/community" }, { label: "Spaces" }]}
      />
      <SpaceAdmin spaces={rows} courses={courses} />
    </div>
  );
}
