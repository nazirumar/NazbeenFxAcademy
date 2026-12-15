import Image from "next/image";
import Link from "next/link";
import { SafeMarkdown } from "@/components/ai-journal/safe-markdown";
import { getPublicMediaAssets, type PublicMediaAsset } from "@/modules/cms/service";
import type { CmsBlock } from "@/modules/cms/schemas";

/**
 * Safe renderer for CMS blocks. Every value comes from the Zod-validated block
 * schema; links are internal paths and images come from the private media
 * registry. No raw HTML/CSS/JS is ever injected.
 */
function InternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
    >
      {children}
    </Link>
  );
}

function MediaImage({ asset, className }: { asset: PublicMediaAsset; className?: string }) {
  return (
    <Image
      src={`/api/media/${asset.id}`}
      alt={asset.altText}
      width={asset.width ?? 1200}
      height={asset.height ?? 675}
      unoptimized
      className={className}
    />
  );
}

function collectImageIds(blocks: CmsBlock[]): string[] {
  const ids: string[] = [];
  for (const block of blocks) {
    if (block.type === "HERO" && block.imageAssetId) ids.push(block.imageAssetId);
    if (block.type === "FEATURE_GRID") {
      for (const item of block.items) if (item.imageAssetId) ids.push(item.imageAssetId);
    }
  }
  return ids;
}

function Block({ block, media }: { block: CmsBlock; media: Map<string, PublicMediaAsset> }) {
  switch (block.type) {
    case "HERO": {
      const image = block.imageAssetId ? media.get(block.imageAssetId) : undefined;
      return (
        <section className="rounded-2xl border border-border bg-surface p-6 sm:p-10">
          {block.eyebrow ? (
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">{block.eyebrow}</p>
          ) : null}
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {block.heading}
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {block.description}
          </p>
          {image ? (
            <div className="mt-6 overflow-hidden rounded-xl border border-border">
              <MediaImage asset={image} className="h-auto w-full object-cover" />
            </div>
          ) : null}
          {block.primaryCtaLabel && block.primaryCtaHref ? (
            <div className="mt-6 flex flex-wrap gap-3">
              <InternalLink href={block.primaryCtaHref}>{block.primaryCtaLabel}</InternalLink>
              {block.secondaryCtaLabel && block.secondaryCtaHref ? (
                <Link
                  href={block.secondaryCtaHref}
                  className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {block.secondaryCtaLabel}
                </Link>
              ) : null}
            </div>
          ) : null}
        </section>
      );
    }
    case "RICH_TEXT":
      return (
        <section className="space-y-3">
          {block.heading ? (
            <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.heading}</h2>
          ) : null}
          <SafeMarkdown content={block.body} />
        </section>
      );
    case "LINK_LIST":
      return (
        <section className="space-y-3">
          {block.heading ? (
            <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.heading}</h2>
          ) : null}
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {block.links.map((link, index) => (
              <li key={`${link.href}-${index}`} className="px-4 py-3">
                <Link href={link.href} className="text-sm font-medium text-primary hover:underline">
                  {link.label}
                </Link>
                {link.description ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">{link.description}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      );
    case "FAQ":
      return (
        <section className="space-y-3">
          {block.heading ? (
            <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.heading}</h2>
          ) : null}
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {block.items.map((item, index) => (
              <details key={`${item.question}-${index}`} className="group px-4 py-3">
                <summary className="cursor-pointer text-sm font-medium text-foreground">
                  {item.question}
                </summary>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      );
    case "FEATURE_GRID":
      return (
        <section className="space-y-3">
          {block.heading ? (
            <h2 className="text-lg font-semibold tracking-tight text-foreground">{block.heading}</h2>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {block.items.map((item, index) => {
              const image = item.imageAssetId ? media.get(item.imageAssetId) : undefined;
              return (
                <div key={`${item.title}-${index}`} className="overflow-hidden rounded-xl border border-border bg-surface">
                  {image ? <MediaImage asset={image} className="h-auto w-full object-cover" /> : null}
                  <div className="p-4">
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{item.description}</p>
                    {item.href ? (
                      <Link href={item.href} className="mt-3 inline-block text-xs font-medium text-primary hover:underline">
                        Learn more
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      );
  }
}

export async function CmsBlockRenderer({ blocks }: { blocks: CmsBlock[] }) {
  const media = await getPublicMediaAssets(collectImageIds(blocks));
  return (
    <div className="space-y-10">
      {blocks.map((block, index) => (
        <Block key={`${block.type}-${index}`} block={block} media={media} />
      ))}
    </div>
  );
}
