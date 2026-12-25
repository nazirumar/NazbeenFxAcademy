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
  importHomePageAction,
  importResourcesPageAction,
  publishCmsPageAction,
  removeMediaAssetAction,
  restoreCmsPageRevisionAction,
  saveCmsPageAction,
  submitCmsPageForReviewAction,
  updateMediaAssetAction,
} from "@/modules/cms/actions";
import type { CmsPageInput, CmsPageStatus } from "@/modules/cms/schemas";

type CmsActionInput = Omit<CmsPageInput, "status">;
type CmsStatus = CmsPageStatus;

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
        label="Import Home as draft"
        pendingLabel="Importing..."
        success="Homepage imported as a draft (audited). Edit and review it before publishing."
        redirectTo="/admin/cms/home"
        action={importHomePageAction}
      />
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

type AnyBlock = Record<string, unknown> & { type: string; id?: string; visible?: boolean };

function newId() {
  return "blk_" + Math.random().toString(36).slice(2, 10);
}

function ensureBlockShape(block: AnyBlock): AnyBlock {
  return { ...block, id: typeof block.id === "string" && block.id ? block.id : newId(), visible: block.visible !== false };
}

function defaultBlock(type: string): AnyBlock {
  const base = { id: newId(), visible: true, type };
  switch (type) {
    case "HERO":
      return { ...base, eyebrow: "Eyebrow", heading: "Section heading", description: "Short supporting description.", primaryCtaLabel: "Primary action", primaryCtaHref: "/", secondaryCtaLabel: "Secondary action", secondaryCtaHref: "/about" };
    case "RICH_TEXT":
      return { ...base, heading: "Section heading", body: "Write clear, helpful content here." };
    case "LINK_LIST":
      return { ...base, heading: "Links", links: [{ label: "Example link", href: "/about", description: "Short description" }] };
    case "FAQ":
      return { ...base, heading: "Frequently asked questions", items: [{ question: "Question?", answer: "Answer." }] };
    case "FEATURE_GRID":
      return { ...base, heading: "Features", items: [{ title: "Feature", description: "Description", href: "/about" }] };
    case "PHILOSOPHY":
      return { ...base, eyebrow: "Why this exists", heading: "Philosophy", description: "Supporting copy.", items: [{ title: "Value", description: "Description" }] };
    case "LEARNING_FRAMEWORK":
      return { ...base, eyebrow: "Framework", heading: "How it works", description: "Supporting copy.", steps: [{ title: "Step", headline: "Headline", description: "Description" }] };
    case "FEATURED_PATHS":
      return { ...base, eyebrow: "Learning paths", heading: "Featured paths", description: "Supporting copy.", pathSlugs: ["forex-foundations"] };
    case "PLATFORM_FEATURES":
      return { ...base, eyebrow: "Platform", heading: "Platform features", description: "Supporting copy.", items: [{ title: "Feature", description: "Description", href: "/dashboard" }] };
    case "RISK_PRINCIPLES":
      return { ...base, eyebrow: "Risk first", heading: "Risk principles", description: "Supporting copy.", items: [{ title: "Principle", description: "Description" }] };
    case "FREE_LEARNING":
      return { ...base, eyebrow: "Free learning", heading: "Start with free resources", description: "Supporting copy.", resourceSlugs: [], ctaLabel: "Browse resources", ctaHref: "/resources" };
    case "MEMBERSHIP_PREVIEW":
      return { ...base, eyebrow: "Membership", heading: "Membership options", description: "Supporting copy.", planSlugs: [] };
    case "FINAL_CTA":
      return { ...base, heading: "Ready to begin?", description: "Supporting copy.", primaryCtaLabel: "Get started", primaryCtaHref: "/register", secondaryCtaLabel: "Learn more", secondaryCtaHref: "/about" };
    default:
      return { ...base, heading: "Section", body: "Content" };
  }
}

const BLOCK_TYPES = ["HERO","RICH_TEXT","LINK_LIST","FAQ","FEATURE_GRID","PHILOSOPHY","LEARNING_FRAMEWORK","FEATURED_PATHS","PLATFORM_FEATURES","RISK_PRINCIPLES","FREE_LEARNING","MEMBERSHIP_PREVIEW","FINAL_CTA"] as const;

function moveItem<T>(arr: T[], from: number, to: number) {
  const copy = [...arr];
  const [item] = copy.splice(from, 1);
  if (item === undefined) return arr;
  copy.splice(to, 0, item);
  return copy;
}

function fieldLabel(label: string) {
  return <span className="text-[11px] font-medium text-muted-foreground">{label}</span>;
}

function TextField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <label className="grid gap-1">{fieldLabel(label)}<Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></label>;
}
function AreaField({ label, value, onChange, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return <label className="grid gap-1">{fieldLabel(label)}<Textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}

function AssetSelect({ label, value, onChange, mediaAssets }: { label: string; value: string; onChange: (v: string) => void; mediaAssets: MediaOption[] }) {
  return (
    <label className="grid gap-1">
      {fieldLabel(label)}
      <select className="h-9 rounded-md border border-border bg-background px-2 text-xs" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">None</option>
        {mediaAssets.map((a) => <option key={a.id} value={a.id}>{a.altText} ({a.id.slice(0, 8)})</option>)}
      </select>
    </label>
  );
}

function SectionFields({ block, onChange, mediaAssets }: { block: AnyBlock; onChange: (next: AnyBlock) => void; mediaAssets: MediaOption[] }) {
  const set = (k: string, v: unknown) => onChange({ ...block, [k]: v });
  const t = block.type;
  if (t === "HERO" || t === "FINAL_CTA") {
    return <div className="grid gap-3 sm:grid-cols-2">
      {(t==="HERO") ? <TextField label="Eyebrow" value={String(block.eyebrow ?? "")} onChange={(v)=>set("eyebrow", v || undefined)} /> : <div />}
      <TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v)} />
      <div className="sm:col-span-2"><AreaField label="Description" value={String(block.description ?? "")} onChange={(v)=>set("description", v)} /></div>
      <TextField label="Primary CTA label" value={String(block.primaryCtaLabel ?? "")} onChange={(v)=>set("primaryCtaLabel", v || undefined)} />
      <TextField label="Primary CTA href (internal path)" value={String(block.primaryCtaHref ?? "")} onChange={(v)=>set("primaryCtaHref", v || undefined)} placeholder="/register" />
      <TextField label="Secondary CTA label" value={String(block.secondaryCtaLabel ?? "")} onChange={(v)=>set("secondaryCtaLabel", v || undefined)} />
      <TextField label="Secondary CTA href (internal path)" value={String(block.secondaryCtaHref ?? "")} onChange={(v)=>set("secondaryCtaHref", v || undefined)} placeholder="/about" />
      {t==="HERO" ? <><AssetSelect label="Desktop image" value={String(block.imageAssetId ?? "")} onChange={(v)=>set("imageAssetId", v || undefined)} mediaAssets={mediaAssets} /><AssetSelect label="Mobile image (optional)" value={String(block.mobileImageAssetId ?? "")} onChange={(v)=>set("mobileImageAssetId", v || undefined)} mediaAssets={mediaAssets} /></> : null}
    </div>;
  }
  if (t === "RICH_TEXT") {
    return <div className="grid gap-3"><TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v || undefined)} /><AreaField label="Body (markdown/plain text)" value={String(block.body ?? "")} onChange={(v)=>set("body", v)} rows={6} /></div>;
  }
  if (t === "FEATURED_PATHS") {
    return <div className="grid gap-3 sm:grid-cols-2"><TextField label="Eyebrow" value={String(block.eyebrow ?? "")} onChange={(v)=>set("eyebrow", v || undefined)} /><TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v)} /><div className="sm:col-span-2"><AreaField label="Description" value={String(block.description ?? "")} onChange={(v)=>set("description", v || undefined)} /></div><div className="sm:col-span-2"><TextField label="Learning path slugs (comma-separated)" value={Array.isArray(block.pathSlugs)? block.pathSlugs.join(", ") : ""} onChange={(v)=>set("pathSlugs", v.split(",").map(s=>s.trim()).filter(Boolean))} placeholder="forex-foundations, price-action-mastery" /></div></div>;
  }
  if (t === "FREE_LEARNING") {
    return <div className="grid gap-3 sm:grid-cols-2"><TextField label="Eyebrow" value={String(block.eyebrow ?? "")} onChange={(v)=>set("eyebrow", v || undefined)} /><TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v)} /><div className="sm:col-span-2"><AreaField label="Description" value={String(block.description ?? "")} onChange={(v)=>set("description", v || undefined)} /></div><div className="sm:col-span-2"><TextField label="Resource slugs (comma-separated, optional)" value={Array.isArray(block.resourceSlugs)? block.resourceSlugs.join(", ") : ""} onChange={(v)=>set("resourceSlugs", v.split(",").map(s=>s.trim()).filter(Boolean))} /></div><TextField label="CTA label" value={String(block.ctaLabel ?? "")} onChange={(v)=>set("ctaLabel", v || undefined)} /><TextField label="CTA href" value={String(block.ctaHref ?? "")} onChange={(v)=>set("ctaHref", v || undefined)} /></div>;
  }
  if (t === "MEMBERSHIP_PREVIEW") {
    return <div className="grid gap-3 sm:grid-cols-2"><TextField label="Eyebrow" value={String(block.eyebrow ?? "")} onChange={(v)=>set("eyebrow", v || undefined)} /><TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v)} /><div className="sm:col-span-2"><AreaField label="Description" value={String(block.description ?? "")} onChange={(v)=>set("description", v || undefined)} /></div><div className="sm:col-span-2"><TextField label="Plan slugs (comma-separated, optional)" value={Array.isArray(block.planSlugs)? block.planSlugs.join(", ") : ""} onChange={(v)=>set("planSlugs", v.split(",").map(s=>s.trim()).filter(Boolean))} /></div></div>;
  }
  const listKey = t === "LEARNING_FRAMEWORK" ? "steps" : (t === "LINK_LIST" ? "links" : "items");
  const listValue = (block as Record<string, unknown>)[listKey];
  return <div className="grid gap-3">
    {"eyebrow" in block ? <TextField label="Eyebrow" value={String(block.eyebrow ?? "")} onChange={(v)=>set("eyebrow", v || undefined)} /> : null}
    <TextField label="Heading" value={String(block.heading ?? "")} onChange={(v)=>set("heading", v || undefined)} />
    {"description" in block ? <AreaField label="Description" value={String(block.description ?? "")} onChange={(v)=>set("description", v || undefined)} /> : null}
    <label className="grid gap-1">{fieldLabel(`${listKey} (JSON array)`)}<Textarea rows={8} className="font-mono text-xs" value={JSON.stringify(Array.isArray(listValue) ? listValue : [], null, 2)} onChange={(e)=>{ try { set(listKey, JSON.parse(e.target.value)); } catch { /* keep typing; validated on save */ } }} /></label>
    <p className="text-[11px] text-muted-foreground">This section type uses a structured JSON array for its items. Values are validated on save.</p>
  </div>;
}

type MediaOption = { id: string; altText: string };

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
  mediaAssets = [],
}: {
  pageKey: string;
  initialTitle: string;
  initialSeoTitle: string;
  initialSeoDescription: string;
  initialCanonicalPath: string;
  initialOgImageAssetId: string;
  initialNoIndex: boolean;
  initialBlocks: string;
  status: CmsStatus;
  mediaAssets?: MediaOption[];
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [seoTitle, setSeoTitle] = useState(initialSeoTitle);
  const [seoDescription, setSeoDescription] = useState(initialSeoDescription);
  const [canonicalPath, setCanonicalPath] = useState(initialCanonicalPath);
  const [ogImageAssetId, setOgImageAssetId] = useState(initialOgImageAssetId);
  const [noIndex, setNoIndex] = useState(initialNoIndex);
  const [blocks, setBlocks] = useState<AnyBlock[]>(() => {
    try { const parsed = JSON.parse(initialBlocks) as unknown; return Array.isArray(parsed) ? parsed.map((b) => ensureBlockShape((b ?? {}) as AnyBlock)) : []; } catch { return []; }
  });
  const [advancedJson, setAdvancedJson] = useState(initialBlocks);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [newType, setNewType] = useState<(typeof BLOCK_TYPES)[number]>("HERO");

  function syncAdvanced(next: AnyBlock[]) { setAdvancedJson(JSON.stringify(next, null, 2)); }
  function updateBlocks(next: AnyBlock[]) { setBlocks(next); syncAdvanced(next); }

  function buildInput(): CmsActionInput | null {
    let finalBlocks: unknown = blocks;
    if (showAdvanced) {
      try { finalBlocks = JSON.parse(advancedJson); } catch { toast.error("Advanced JSON must be valid JSON."); return null; }
    }
    return {
      key: pageKey,
      title: title.trim(),
      seo: { title: seoTitle.trim() || undefined, description: seoDescription.trim() || undefined, canonicalPath: canonicalPath.trim() || undefined, ogImageAssetId: ogImageAssetId.trim() || undefined, noIndex },
      blocks: finalBlocks as CmsActionInput["blocks"],
    };
  }

  function run(action: (input: CmsActionInput) => Promise<{ ok: boolean; error?: { message?: string } }>, okMessage: string) {
    const input = buildInput();
    if (!input) return;
    startTransition(async () => { const result = await action(input); const error = err(result); if (error) toast.error(error); else { toast.success(okMessage); router.refresh(); } });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="cms-title">Title</Label><Input id="cms-title" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="space-y-1"><Label htmlFor="cms-seo-title">SEO title (optional)</Label><Input id="cms-seo-title" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} /></div>
      </div>
      <div className="space-y-1"><Label htmlFor="cms-seo-description">SEO description (optional)</Label><Textarea id="cms-seo-description" rows={2} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="cms-canonical">Canonical path (optional)</Label><Input id="cms-canonical" value={canonicalPath} onChange={(e) => setCanonicalPath(e.target.value)} placeholder="/about" /></div>
        <div className="space-y-1">
          <Label htmlFor="cms-og">OG image (optional)</Label>
          <select id="cms-og" className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs" value={ogImageAssetId} onChange={(e) => setOgImageAssetId(e.target.value)}>
            <option value="">None</option>
            {mediaAssets.map((a) => <option key={a.id} value={a.id}>{a.altText} ({a.id.slice(0, 8)})</option>)}
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={noIndex} onChange={(e) => setNoIndex(e.target.checked)} />noIndex (omit from search indexing)</label>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-medium text-foreground">Page sections</p><p className="text-[11px] text-muted-foreground">Add, edit, reorder, hide/show, duplicate, or remove sections. Only validated structured content is saved.</p></div>
          <div className="flex items-center gap-2">
            <select className="h-9 rounded-md border border-border bg-background px-2 text-xs" value={newType} onChange={(e)=>setNewType(e.target.value as (typeof BLOCK_TYPES)[number])}>{BLOCK_TYPES.map((t)=><option key={t} value={t}>{t}</option>)}</select>
            <Button type="button" size="sm" variant="outline" onClick={()=>updateBlocks([...blocks, defaultBlock(newType)])}>Add section</Button>
          </div>
        </div>

        <div className="space-y-3">
          {blocks.map((block, index) => (
            <div
              key={String(block.id ?? index)}
              className="rounded-xl border border-border bg-background/40 p-4"
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(index)); }}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
              onDrop={(e) => {
                e.preventDefault();
                const from = Number(e.dataTransfer.getData("text/plain"));
                if (Number.isNaN(from) || from === index) return;
                updateBlocks(moveItem(blocks, from, index));
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2"><span className="cursor-grab select-none text-muted-foreground" title="Drag to reorder">⋮⋮</span><span className="rounded-md bg-surface px-2 py-1 text-[11px] font-medium text-foreground">{block.type}</span><span className="text-[11px] text-muted-foreground">#{index + 1}</span>{block.visible === false ? <span className="text-[11px] text-amber-500">Hidden</span> : null}</div>
                <div className="flex flex-wrap gap-1">
                  <Button type="button" size="sm" variant="ghost" disabled={index===0} onClick={()=>updateBlocks(moveItem(blocks,index,index-1))}>Up</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={index===blocks.length-1} onClick={()=>updateBlocks(moveItem(blocks,index,index+1))}>Down</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={()=>{ const copy=[...blocks]; copy[index]={...block, visible: block.visible === false}; updateBlocks(copy); }}>{block.visible===false?"Show":"Hide"}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={()=>{ const copy=[...blocks]; copy.splice(index+1,0,{...structuredClone(block), id:newId()}); updateBlocks(copy); }}>Duplicate</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={()=>{ if(!confirm("Remove this section?")) return; updateBlocks(blocks.filter((_,i)=>i!==index)); }}>Remove</Button>
                </div>
              </div>
              <div className="mt-3"><SectionFields block={block} mediaAssets={mediaAssets} onChange={(next)=>{ const copy=[...blocks]; copy[index]=ensureBlockShape(next); updateBlocks(copy); }} /></div>
            </div>
          ))}
          {blocks.length === 0 ? <p className="rounded-lg border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">No sections yet. Add a section to start building this page.</p> : null}
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border/70 p-3">
        <label className="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={showAdvanced} onChange={(e)=>{ setShowAdvanced(e.target.checked); if(e.target.checked) syncAdvanced(blocks); }} />Advanced JSON mode (validated on save)</label>
        {showAdvanced ? <Textarea rows={14} className="font-mono text-xs" value={advancedJson} onChange={(e)=>setAdvancedJson(e.target.value)} /> : <p className="text-[11px] text-muted-foreground">Use advanced mode only when needed. The visual editor covers normal section editing.</p>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={() => run((input) => saveCmsPageAction(pageKey, input), "Draft saved.")}>Save draft</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || status === "ARCHIVED"} onClick={() => startTransition(async () => { const result = await submitCmsPageForReviewAction(pageKey); const error = err(result); if (error) toast.error(error); else { toast.success("Submitted for review."); router.refresh(); } })}>Submit for review</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || status === "ARCHIVED"} onClick={() => { if (!confirm("Publish this page now? The published content will be served publicly.")) return; startTransition(async () => { const result = await publishCmsPageAction(pageKey); const error = err(result); if (error) toast.error(error); else { toast.success("Published."); router.refresh(); } }); }}>Publish</Button>
        <Button type="button" size="sm" variant="outline" disabled={pending || status === "ARCHIVED"} onClick={() => { if (!confirm("Archive this page? It will no longer be publicly served.")) return; startTransition(async () => { const result = await archiveCmsPageAction(pageKey); const error = err(result); if (error) toast.error(error); else { toast.success("Archived."); router.refresh(); } }); }}>Archive</Button>
      </div>
    </div>
  );
}


export function RestoreRevisionButton({ pageKey, revisionId }: { pageKey: string; revisionId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (!confirm("Restore this revision as the current draft? The published page (if any) will be replaced by this draft until republished.")) return;
        startTransition(async () => {
          const result = await restoreCmsPageRevisionAction(pageKey, revisionId);
          const error = err(result);
          if (error) toast.error(error);
          else { toast.success("Revision restored as draft."); router.refresh(); }
        });
      }}
    >
      Restore
    </Button>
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

export function MediaRemoveButton({ id, references = 0 }: { id: string; references?: number }) {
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
          if (references > 0) {
            const ok = confirm(`This asset is referenced by ${references} CMS field(s). Remove it anyway? Pages may show missing images until references are replaced.`);
            if (!ok) return;
            const result = await removeMediaAssetAction(id, { force: true });
            const error = err(result);
            if (error) toast.error(error); else { toast.success("Media asset removed (forced, audited)."); router.refresh(); }
            return;
          }
          if (!confirm("Remove this media asset?")) return;
          const result = await removeMediaAssetAction(id);
          const error = err(result);
          if (error) toast.error(error); else { toast.success("Media asset removed (audited)."); router.refresh(); }
        })
      }
    >
      {references > 0 ? `Remove (${references} refs)` : "Remove"}
    </Button>
  );
}

export function MediaLibraryManager({
  assets,
  canManage,
  referenceCounts,
}: {
  assets: { id: string; storageKey: string; provider: string; mimeType: string; byteSize: number; width: number | null; height: number | null; altText: string; caption: string | null; createdAt: Date | string }[];
  canManage: boolean;
  referenceCounts: Record<string, number>;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const filtered = assets.filter((a) => {
    const q = query.trim().toLowerCase();
    if (q && !(`${a.altText} ${a.id} ${a.caption ?? ""}`.toLowerCase().includes(q))) return false;
    if (type !== "all" && a.mimeType !== type) return false;
    return true;
  });
  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by alt text or id" className="max-w-xs" />
        <select className="h-9 rounded-md border border-border bg-background px-2 text-xs" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All types</option>
          <option value="image/png">PNG</option>
          <option value="image/jpeg">JPEG</option>
          <option value="image/webp">WebP</option>
        </select>
        <span className="self-center text-xs text-muted-foreground">{filtered.length} item(s)</span>
      </div>
      {filtered.length === 0 ? (
        <p className="px-2 py-6 text-sm text-muted-foreground">No media assets match.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {filtered.map((asset) => (
            <MediaRow key={asset.id} asset={asset} canManage={canManage} references={referenceCounts[asset.id] ?? 0} />
          ))}
        </ul>
      )}
    </div>
  );
}

function MediaRow({
  asset,
  canManage,
  references,
}: {
  asset: { id: string; storageKey: string; provider: string; mimeType: string; byteSize: number; width: number | null; height: number | null; altText: string; caption: string | null; createdAt: Date | string };
  canManage: boolean;
  references: number;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [altText, setAltText] = useState(asset.altText);
  const [caption, setCaption] = useState(asset.caption ?? "");
  const [editing, setEditing] = useState(false);
  const dirty = altText !== asset.altText || caption !== (asset.caption ?? "");
  return (
    <li className="flex flex-wrap items-start justify-between gap-4 py-3">
      <div className="flex min-w-0 gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/media/${asset.id}`} alt={asset.altText} className="h-16 w-24 rounded border border-border bg-background object-cover" loading="lazy" />
        <div className="min-w-0">
          {editing && canManage ? (
            <div className="space-y-2">
              <Input value={altText} onChange={(e) => setAltText(e.target.value)} placeholder="Alt text" className="h-8 text-xs" />
              <Input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" className="h-8 text-xs" />
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={pending || !dirty || altText.trim().length < 1} onClick={() => startTransition(async () => {
                  const result = await updateMediaAssetAction(asset.id, { altText: altText.trim(), caption: caption.trim() || null });
                  const error = err(result);
                  if (error) toast.error(error); else { toast.success("Media details updated."); setEditing(false); router.refresh(); }
                })}>Save</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setAltText(asset.altText); setCaption(asset.caption ?? ""); setEditing(false); }}>Cancel</Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm font-medium text-foreground">{asset.altText}</p>
              {asset.caption ? <p className="text-xs text-muted-foreground">{asset.caption}</p> : null}
            </>
          )}
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{asset.mimeType} · {(asset.byteSize / 1024).toFixed(1)} KB · {asset.provider}{asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ""}</p>
          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">id: {asset.id} · used by {references} CMS field(s)</p>
        </div>
      </div>
      {canManage ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(asset.id); toast.success("Asset id copied."); }}>Copy ID</Button>
          {!editing ? <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>Edit</Button> : null}
          <MediaRemoveButton id={asset.id} references={references} />
        </div>
      ) : null}
    </li>
  );
}
