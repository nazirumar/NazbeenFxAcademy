"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { upsertSpaceAction, setSpaceStatusAction, reorderSpacesAction } from "@/modules/community/admin-actions";

interface SpaceRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: string;
  courseId: string | null;
  posting: string;
  status: string;
  sortOrder: number;
  threadCount: number;
  followerCount: number;
}

/** Admin space management (client): create/edit/reorder/archive. */
export function SpaceAdmin({ spaces, courses }: { spaces: SpaceRow[]; courses: { id: string; title: string }[] }) {
  const [pending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState("GENERAL");
  const [courseId, setCourseId] = useState("");
  const [posting, setPosting] = useState("OPEN");
  const [orderIds, setOrderIds] = useState<string[]>(spaces.map((space) => space.id));

  const reset = () => {
    setEditingId(null);
    setSlug("");
    setName("");
    setDescription("");
    setKind("GENERAL");
    setCourseId("");
    setPosting("OPEN");
  };

  const loadForEdit = (space: SpaceRow) => {
    setEditingId(space.id);
    setSlug(space.slug);
    setName(space.name);
    setDescription(space.description);
    setKind(space.kind);
    setCourseId(space.courseId ?? "");
    setPosting(space.posting);
  };

  const submit = () => {
    startTransition(async () => {
      const result = await upsertSpaceAction({
        ...(editingId ? { id: editingId } : {}),
        slug,
        name,
        description,
        kind: kind as "GENERAL",
        courseId: kind === "COURSE" ? courseId : null,
        posting: posting as "OPEN",
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(editingId ? "Space updated." : "Space created.");
      reset();
    });
  };

  const archive = (space: SpaceRow, status: "ACTIVE" | "ARCHIVED") => {
    startTransition(async () => {
      const result = await setSpaceStatusAction({ id: space.id, status });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(status === "ACTIVE" ? "Space activated." : "Space archived.");
    });
  };

  const move = (index: number, direction: -1 | 1) => {
    const next = [...orderIds];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    const a = next[index]!;
    const b = next[target]!;
    next[index] = b;
    next[target] = a;
    setOrderIds(next);
    startTransition(async () => {
      const result = await reorderSpacesAction(next);
      if (!result.ok) toast.error(result.error.message);
    });
  };

  const byOrder = orderIds
    .map((id) => spaces.find((space) => space.id === id))
    .filter((space): space is SpaceRow => Boolean(space));

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">{editingId ? "Edit space" : "Create space"}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="space-slug">Slug</Label>
            <Input id="space-slug" value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="technical-analysis" className="font-mono" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="space-name">Name</Label>
            <Input id="space-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Technical Analysis" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="space-description">Description</Label>
            <Input id="space-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is discussed here" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="space-kind">Kind</Label>
            <select id="space-kind" value={kind} onChange={(event) => setKind(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
              <option value="GENERAL">General topic board</option>
              <option value="COURSE">Course-bound (enrollment enforced)</option>
            </select>
          </div>
          {kind === "COURSE" ? (
            <div className="space-y-1">
              <Label htmlFor="space-course">Course</Label>
              <select id="space-course" value={courseId} onChange={(event) => setCourseId(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
                <option value="">Select a course…</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.title}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="space-posting">Posting</Label>
              <select id="space-posting" value={posting} onChange={(event) => setPosting(event.target.value)} className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm">
                <option value="OPEN">Open to all students</option>
                <option value="STAFF_ONLY">Staff-posted (everyone reads)</option>
              </select>
            </div>
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <Button type="button" size="sm" disabled={pending} onClick={submit}>
            {editingId ? "Save changes" : "Create space"}
          </Button>
          {editingId ? (
            <Button type="button" size="sm" variant="ghost" onClick={reset}>Cancel</Button>
          ) : null}
        </div>
      </div>

      <ul className="space-y-2">
        {byOrder.map((space, index) => (
          <li key={space.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {space.name} <span className="ml-1 font-mono text-xs text-muted-foreground">/{space.slug}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {space.status === "ACTIVE" ? "Active" : "Archived"} · {space.kind === "COURSE" ? "course-bound" : space.posting === "STAFF_ONLY" ? "staff-posted" : "open"} · {space.threadCount} discussion(s) · {space.followerCount} follower(s)
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button type="button" size="sm" variant="outline" onClick={() => move(index, -1)} aria-label={`Move ${space.name} up`}>↑</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => move(index, 1)} aria-label={`Move ${space.name} down`}>↓</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => loadForEdit(space)}>Edit</Button>
                {space.status === "ACTIVE" ? (
                  <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => archive(space, "ARCHIVED")}>Archive</Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => archive(space, "ACTIVE")}>Activate</Button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type { SpaceRow };
