"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  archiveCmsPageAction,
  createCmsPageAction,
  importAboutPageAction,
  importContactPageAction,
  importFaqPageAction,
  importResourcesPageAction,
  publishCmsPageAction,
  removeMediaAssetAction,
  saveCmsPageAction,
  submitCmsPageForReviewAction,
} from "@/modules/cms/actions";
import type { CmsPageInput } from "@/modules/cms/schemas";

function err(result: { ok: boolean; error?: { message?: string } }): string | null {
  return result.ok ? null : (result.error?.message ?? "Something went wrong.");
}

export function CreateCmsPageForm() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [key, setKey] = useState("");
  const [title, setTitle] = useState("");
  const [heading, setHeading] = useState("");
  const [description, setDescription] = useState("");
  const valid = key.length >= 2 && title.trim().length >= 3 && heading.trim().length >= 2 && description.trim().length >= 1;

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        startTransition(async () => {
          const result = await createCmsPageAction({
            key,
            title,
            seo: {},
            blocks: [
              {
                type: "HERO",
                heading,
                description,
              },
            ],
          });
          const error = err(result);
          if (error) {
            toast.error(error);
            return;
          }
          toast.success("Draft created (audited).");
          router.push(`/admin/cms/${key}`);
          router.refresh();
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="cms-key">Page key</Label>
        <Input id="cms-key" value={key} onChange={(event) => setKey(event.target.value)} placeholder="practice-plan" />
        <p className="text-[11px] text-muted-foreground">Lowercase letters, numbers and hyphens. Used in the public URL.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="cms-title">Internal title</Label>
        <Input id="cms-title" value={title} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="cms-heading">Hero heading</Label>
        <Input id="cms-heading" value={heading} onChange={(event) => setHeading(event.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="cms-description">Hero description</Label>
        <Textarea id="cms-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
      </div>
      <Button type="submit" size="sm" disabled={pending || !valid}>Create draft</Button>
    </form>
  );
}

function ImportButton({
  label,
  pendingLabel,
  success,
  redirectTo,
  action,
}: {
  label: string;
  pendingLabel: string;
  success: string;
  redirectTo?: string;
  action: () => Promise<{ ok: boolean; error?: { message?: string } }>;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await action();
          const error = err(result);
          if (error) toast.error(error);
          else {
            toast.success(success);
            if (redirectTo) router.push(redirectTo);
            router.refresh();
          }
        })
      }
    >
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function ImportFaqButton() {
  return (
    <ImportButton
      label="Import static FAQ as draft"
      pendingLabel="Importing..."
      success="Static FAQ imported as a draft (audited). Review it before publishing."
      redirectTo="/admin/cms/faq"
      action={importFaqPageAction}
    />
  );
}

export function ImportMarketingPagesButtons() {
  return (
    <div className="flex flex-wrap gap-2">
      <ImportButton
        label="Import About as draft"
        pendingLabel="Importing..."
        success="About page imported as a draft (audited). Review it before publishing."
        redirectTo="/admin/cms/about"
        action={importAboutPageAction}
      />
      <ImportButton
        label="Import Contact as draft"
        pendingLabel="Importing..."
        success="Contact page imported as a draft (audited). Review it before publishing."
        redirectTo="/admin/cms/contact"
        action={importContactPageAction}
      />
      <ImportButton
        label="Import Resources as draft"
        pendingLabel="Importing..."
        success="Resources page imported as a draft (audited). Review it before publishing."
        redirectTo="/admin/cms/resources"
        action={importResourcesPageAction}
      />
    </div>
  );
}

export function CmsPageEditor({
  pageKey,
  initialTitle,
  initialSeoTitle,
  initialSeoDescription,
  initialCanonicalPath,
  initialOgImageAssetId,
  initialNoIndex,
  initialBlocks,
  status,
}: {
  pageKey: string;
  initialTitle: string;
  initialSeoTitle: string;
  initialSeoDescription: string;
  initialCanonicalPath: string;
  initialOgImageAssetId: string;
  initialNoIndex: boolean;
  initialBlocks: string;
  status: string;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [seoTitle, setSeoTitle] = useState(initialSeoTitle);
  const [seoDescription, setSeoDescription] = useState(initialSeoDescription);
  const [canonicalPath, setCanonicalPath] = useState(initialCanonicalPath);
  const [ogImageAssetId, setOgImageAssetId] = useState(initialOgImageAssetId);
  const [noIndex, setNoIndex] = useState(initialNoIndex);
  const [blocks, setBlocks] = useState(initialBlocks);
  const isDirty =
    title !== initialTitle ||
    seoTitle !== initialSeoTitle ||
    seoDescription !== initialSeoDescription ||
    canonicalPath !== initialCanonicalPath ||
    ogImageAssetId !== initialOgImageAssetId ||
    noIndex !== initialNoIndex ||
    blocks !== initialBlocks;

  const payload = (): Omit<CmsPageInput, "status"> | null => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(blocks);
    } catch {
      toast.error("Blocks must be valid JSON.");
      return null;
    }
    if (!Array.isArray(parsed)) {
      toast.error("Blocks must be a JSON array.");
      return null;
    }
    return {
      key: pageKey,
      title,
      seo: {
        ...(seoTitle ? { title: seoTitle } : {}),
        ...(seoDescription ? { description: seoDescription } : {}),
        ...(canonicalPath ? { canonicalPath } : {}),
        ...(ogImageAssetId ? { ogImageAssetId } : {}),
        noIndex,
      },
      blocks: parsed as CmsPageInput["blocks"],
    };
  };

  const act = (action: "save" | "review" | "publish" | "archive") => {
    const input = payload();
    if (!input) return;
    startTransition(async () => {
      const result =
        action === "save"
          ? await saveCmsPageAction(pageKey, input)
          : action === "review"
            ? await submitCmsPageForReviewAction(pageKey)
            : action === "publish"
              ? await publishCmsPageAction(pageKey)
              : await archiveCmsPageAction(pageKey);
      const error = err(result);
      if (error) toast.error(error);
      else {
        toast.success("Saved (audited).");
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor="cms-edit-title">Internal title</Label>
        <Input id="cms-edit-title" value={title} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="cms-seo-title">SEO title (optional)</Label>
          <Input id="cms-seo-title" value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cms-canonical">Canonical path (optional)</Label>
          <Input id="cms-canonical" value={canonicalPath} onChange={(event) => setCanonicalPath(event.target.value)} placeholder={`/pages/${pageKey}`} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cms-og-image">Open Graph image asset id (optional)</Label>
          <Input id="cms-og-image" value={ogImageAssetId} onChange={(event) => setOgImageAssetId(event.target.value)} placeholder="cm…" />
          <p className="text-[11px] text-muted-foreground">Copy an id from the media library.</p>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="cms-seo-description">SEO description (optional, 20–300 chars)</Label>
        <Textarea id="cms-seo-description" value={seoDescription} onChange={(event) => setSeoDescription(event.target.value)} rows={2} />
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={noIndex} onChange={(event) => setNoIndex(event.target.checked)} className="size-3.5" />
        noIndex — ask search engines not to index this page
      </label>
      <div className="space-y-1">
        <Label htmlFor="cms-blocks">Blocks (JSON)</Label>
        <Textarea id="cms-blocks" value={blocks} onChange={(event) => setBlocks(event.target.value)} rows={18} className="font-mono text-xs" />
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Allowed block types: HERO, RICH_TEXT, LINK_LIST, FAQ, FEATURE_GRID. Links must be internal paths starting with /. Raw HTML, CSS and JavaScript are rejected.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => act("save")}>Save draft</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || isDirty || status !== "DRAFT"} onClick={() => act("review")}>Submit for review</Button>
        <Button type="button" size="sm" disabled={pending || isDirty || status === "ARCHIVED"} onClick={() => act("publish")}>Publish</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || status === "ARCHIVED"} onClick={() => act("archive")}>Archive</Button>
      </div>
      {isDirty ? <p className="text-[11px] text-amber-300">Save your changes before submitting for review or publishing.</p> : null}
    </div>
  );
}

export function MediaUploadForm() {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [altText, setAltText] = useState("");

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!file || altText.trim().length < 1) return;
        startTransition(async () => {
          const body = new FormData();
          body.set("file", file);
          body.set("altText", altText);
          const response = await fetch("/api/admin/media", { method: "POST", body });
          const result = (await response.json()) as { ok: boolean; error?: { message?: string } };
          const error = err(result);
          if (error) toast.error(error);
          else {
            toast.success("Image uploaded to private storage (audited).");
            setFile(null);
            setAltText("");
            router.refresh();
          }
        });
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="media-file">Image (PNG, JPEG or WebP, max 5 MB)</Label>
        <Input id="media-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="media-alt">Alt text</Label>
        <Input id="media-alt" value={altText} onChange={(event) => setAltText(event.target.value)} />
      </div>
      <Button type="submit" size="sm" disabled={pending || !file || altText.trim().length < 1}>Upload</Button>
    </form>
  );
}

export function MediaRemoveButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await removeMediaAssetAction(id);
          const error = err(result);
          if (error) toast.error(error);
          else {
            toast.success("Media asset removed (audited).");
            router.refresh();
          }
        })
      }
    >
      Remove
    </Button>
  );
}
