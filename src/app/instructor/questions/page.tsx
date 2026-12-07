import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { requireAuthenticatedUser } from "@/lib/authorization";
import { listCourseQuestions } from "@/modules/instructors/workspace";

interface QuestionsPageProps {
  searchParams: Promise<Record<string, string | undefined>>;
}

export const metadata = { title: "Course questions — Instructor" };

export default async function InstructorQuestionsPage({ searchParams }: QuestionsPageProps) {
  const user = await requireAuthenticatedUser("/instructor/questions");
  const query = await searchParams;
  const filter = query.filter === "unanswered" ? "unanswered" as const : "recent" as const;
  const result = await listCourseQuestions(user, filter);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Course questions"
        description="Questions from the community spaces of your assigned courses — one shared discussion system, not a separate queue."
        crumbs={[{ label: "Instructor", href: "/instructor" }, { label: "Questions" }]}
      />
      <nav className="flex gap-2 text-sm">
        <Link href="/instructor/questions" className={`rounded-lg border border-border px-3 py-1.5 ${filter === "recent" ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>Recent</Link>
        <Link href="/instructor/questions?filter=unanswered" className={`rounded-lg border border-border px-3 py-1.5 ${filter === "unanswered" ? "bg-primary/10 text-primary" : "bg-surface hover:text-primary"}`}>Unanswered</Link>
      </nav>
      {result.ok && result.rows && result.rows.length > 0 ? (
        <ul className="space-y-2">
          {result.rows.map((thread) => (
            <li key={thread.id} className="rounded-xl border border-border bg-surface p-3 text-sm">
              <span className="font-medium">{thread.title}</span>
              <p className="text-xs text-muted-foreground">
                {thread.courseTitle} · {thread.spaceTitle} · by {thread.authorName} · {thread.postCount} post(s)
                {thread.lastPostAt ? ` · last ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(thread.lastPostAt)}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted-foreground">
          {filter === "unanswered" ? "No unanswered questions — great." : "No questions in your assigned courses yet."}
        </p>
      )}
    </div>
  );
}
