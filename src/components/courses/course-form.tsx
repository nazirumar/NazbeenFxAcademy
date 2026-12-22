"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createCourseAction, updateCourseAction } from "@/modules/courses/actions";
import { idleFormState } from "@/types/actions";

export interface CourseFormValues {
  id?: string;
  title: string;
  slug: string;
  shortDescription: string;
  fullDescription: string;
  categoryId: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  access: "FREE" | "PREMIUM";
  estimatedDurationHours: number;
  thumbnailUrl: string;
  coverImageUrl: string;
  objectives: string;
  prerequisites: string;
  seoTitle: string;
  seoDescription: string;
}

export interface CategoryOption {
  id: string;
  name: string;
}

/**
 * Course details form — create (admin/instructor) and edit share it. All
 * validation is Zod-shared with the server action; the action returns
 * field-level errors.
 */
export function CourseForm({
  mode,
  values,
  categories,
}: {
  mode: "create" | "edit";
  values: CourseFormValues;
  categories: CategoryOption[];
}) {
  const [state, formAction, pending] = useActionState(
    mode === "create" ? createCourseAction : updateCourseAction,
    idleFormState,
  );
  const error = (field: string): string | undefined => state.fieldErrors?.[field]?.[0];

  return (
    <form action={formAction} noValidate className="space-y-5">
      {values.id ? <input type="hidden" name="courseId" value={values.id} /> : null}
      {state.status === "success" && state.message ? (
        <p role="status" className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
          {state.message}
        </p>
      ) : null}
      {state.status === "error" && state.message ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={error("title") ? "" : undefined}>
          <FieldLabel htmlFor="course-title">Title</FieldLabel>
          <Input id="course-title" name="title" defaultValue={values.title} aria-invalid={Boolean(error("title"))} required />
          <FieldError>{error("title")}</FieldError>
        </Field>
        <Field data-invalid={error("slug") ? "" : undefined}>
          <FieldLabel htmlFor="course-slug">Slug (URL)</FieldLabel>
          <Input id="course-slug" name="slug" defaultValue={values.slug} aria-invalid={Boolean(error("slug"))} required />
          <FieldError>{error("slug")}</FieldError>
        </Field>
      </div>

      <Field data-invalid={error("shortDescription") ? "" : undefined}>
        <FieldLabel htmlFor="course-short">Short description (catalog card)</FieldLabel>
        <Textarea id="course-short" name="shortDescription" rows={2} defaultValue={values.shortDescription} aria-invalid={Boolean(error("shortDescription"))} required />
        <FieldError>{error("shortDescription")}</FieldError>
      </Field>

      <Field data-invalid={error("fullDescription") ? "" : undefined}>
        <FieldLabel htmlFor="course-full">Full description</FieldLabel>
        <Textarea id="course-full" name="fullDescription" rows={6} defaultValue={values.fullDescription} aria-invalid={Boolean(error("fullDescription"))} required />
        <p className="text-xs text-muted-foreground">Separate paragraphs with a blank line.</p>
        <FieldError>{error("fullDescription")}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field data-invalid={error("categoryId") ? "" : undefined}>
          <FieldLabel htmlFor="course-category">Category</FieldLabel>
          <select id="course-category" name="categoryId" defaultValue={values.categoryId} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
          <FieldError>{error("categoryId")}</FieldError>
        </Field>
        <Field data-invalid={error("difficulty") ? "" : undefined}>
          <FieldLabel htmlFor="course-difficulty">Difficulty</FieldLabel>
          <select id="course-difficulty" name="difficulty" defaultValue={values.difficulty} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            <option value="BEGINNER">Beginner</option>
            <option value="INTERMEDIATE">Intermediate</option>
            <option value="ADVANCED">Advanced</option>
          </select>
          <FieldError>{error("difficulty")}</FieldError>
        </Field>
        <Field data-invalid={error("access") ? "" : undefined}>
          <FieldLabel htmlFor="course-access">Access</FieldLabel>
          <select id="course-access" name="access" defaultValue={values.access} className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm">
            <option value="FREE">Free</option>
            <option value="PREMIUM">Premium (included with Pro)</option>
          </select>
          <FieldError>{error("access")}</FieldError>
        </Field>
      </div>

      <Field data-invalid={error("estimatedDurationHours") ? "" : undefined}>
        <FieldLabel htmlFor="course-hours">Estimated duration (hours)</FieldLabel>
        <Input id="course-hours" name="estimatedDurationHours" type="number" min={0} max={500} defaultValue={values.estimatedDurationHours} />
        <FieldError>{error("estimatedDurationHours")}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="course-thumb">Thumbnail URL (optional)</FieldLabel>
          <Input id="course-thumb" name="thumbnailUrl" type="url" defaultValue={values.thumbnailUrl} placeholder="https://…" />
          <FieldError>{error("thumbnailUrl")}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="course-cover">Cover image URL (optional)</FieldLabel>
          <Input id="course-cover" name="coverImageUrl" type="url" defaultValue={values.coverImageUrl} placeholder="https://…" />
          <FieldError>{error("coverImageUrl")}</FieldError>
        </Field>
        <p className="text-[11px] text-muted-foreground sm:col-span-2">Use public HTTPS image URLs. Private course files are uploaded per lesson.</p>
      </div>

      <Field>
        <FieldLabel htmlFor="course-objectives">Learning objectives (one per line)</FieldLabel>
        <Textarea id="course-objectives" name="objectives" rows={4} defaultValue={values.objectives} />
        <FieldError>{error("objectives")}</FieldError>
      </Field>

      <Field>
        <FieldLabel htmlFor="course-prereq">Prerequisites (one per line)</FieldLabel>
        <Textarea id="course-prereq" name="prerequisites" rows={3} defaultValue={values.prerequisites} />
        <FieldError>{error("prerequisites")}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="course-seo-title">SEO title (optional)</FieldLabel>
          <Input id="course-seo-title" name="seoTitle" defaultValue={values.seoTitle} />
          <FieldError>{error("seoTitle")}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="course-seo-desc">SEO description (optional)</FieldLabel>
          <Input id="course-seo-desc" name="seoDescription" defaultValue={values.seoDescription} />
          <FieldError>{error("seoDescription")}</FieldError>
        </Field>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : mode === "create" ? "Create course" : "Save course details"}
      </Button>
    </form>
  );
}
