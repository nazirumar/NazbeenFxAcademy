import { PageHeader } from "@/components/shared/page-header";
import { CommunityNav } from "@/components/community/community-nav";
import { DiscussionEditor, type SpaceOption } from "@/components/community/discussion-editor";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listActiveSpaces } from "@/modules/community/spaces";
import { canPostInSpace } from "@/modules/community/access";
import { db } from "@/lib/db";
import { EmptyState } from "@/components/shared/empty-state";

interface NewDiscussionPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

/** New discussion editor. `?lessonId=` comes from the lesson player link. */
export default async function NewDiscussionPage({ searchParams }: NewDiscussionPageProps) {
  const user = await requireAuthenticatedUser("/community/new");
  const query = await searchParams;

  const activeSpaces = await listActiveSpaces();
  const postable: SpaceOption[] = [];
  for (const space of activeSpaces) {
    const allowed = await canPostInSpace(user, space);
    if (allowed.allowed) {
      postable.push({
        id: space.id,
        name: space.name,
        slug: space.slug,
        kind: space.kind,
        courseTitle: space.course?.title ?? null,
      });
    }
  }

  let lessonId: string | undefined;
  let lessonTitle: string | undefined;
  if (query.lessonId) {
    const lesson = await db.lesson.findUnique({
      where: { id: query.lessonId },
      select: { id: true, title: true, status: true, courseId: true },
    });
    if (lesson && lesson.status === "PUBLISHED") {
      lessonId = lesson.id;
      lessonTitle = lesson.title;
    }
  }
  // Course-space preselect when the lesson belongs to a course space.
  let defaultSpaceId = query.spaceId;
  if (!defaultSpaceId && lessonId) {
    const lessonCourse = await db.lesson.findUnique({ where: { id: lessonId }, select: { courseId: true } });
    const courseSpace = activeSpaces.find((space) => space.kind === "COURSE" && space.courseId === lessonCourse?.courseId);
    if (courseSpace) defaultSpaceId = courseSpace.id;
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      <PageHeader
        title="New discussion"
        description="Ask a question, open an educational analysis or start a process discussion. Education only — no signals, no profit claims."
        crumbs={[{ label: "Home", href: "/" }, { label: "Community", href: "/community" }, { label: "New discussion" }]}
      />
      <CommunityNav active="/community" />

      {postable.length === 0 ? (
        <EmptyState
          title="No spaces you can post in yet"
          description="Your community posting privileges may be suspended, or course spaces require enrollment. You can still read and follow discussions."
        />
      ) : (
        <DiscussionEditor spaces={postable} defaultSpaceId={defaultSpaceId} lessonId={lessonId} lessonTitle={lessonTitle} />
      )}
    </div>
  );
}
