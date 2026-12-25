"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Textarea } from "@/components/ui/textarea";
import { saveBrandSettingsAction } from "@/modules/brand/actions";
import { BRAND_COLOR_TOKENS, BRAND_FONT_PRESETS, BRAND_THEME_MODES, BRAND_KEYS } from "@/modules/brand/config";

type Asset = { id: string; altText: string; mimeType: string };

type Values = Record<string, string>;

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-xs font-medium text-foreground">{label}</span>
      {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
      {children}
    </label>
  );
}

function AssetPicker({ label, value, onChange, assets }: { label: string; value: string; onChange: (v: string) => void; assets: Asset[] }) {
  const selected = assets.find((a) => a.id === value);
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{label}</span>
        {value ? <button type="button" className="text-[11px] text-primary hover:underline" onClick={() => onChange("")}>Clear</button> : null}
      </div>
      <div className="flex items-center gap-3">
        {selected ? <Image src={`/api/media/${selected.id}`} alt={selected.altText} width={64} height={40} unoptimized className="h-10 w-16 rounded border border-border object-contain bg-background" /> : <div className="flex h-10 w-16 items-center justify-center rounded border border-dashed border-border text-[10px] text-muted-foreground">None</div>}
        <select className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Use default</option>
          {assets.map((a) => <option key={a.id} value={a.id}>{a.altText} ({a.id.slice(0, 8)})</option>)}
        </select>
      </div>
      <p className="text-[11px] text-muted-foreground">Select an image from the Media Library. Upload images in Admin → Media Library first.</p>
    </div>
  );
}

export function BrandManager({ initial, assets }: { initial: Values; assets: Asset[] }) {
  const [values, setValues] = useState<Values>(initial);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const set = (k: string, v: string) => setValues((prev) => ({ ...prev, [k]: v }));

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveBrandSettingsAction(values);
          if (!result.ok) toast.error(result.error.message);
          else { toast.success(`Brand settings saved (${result.data.count} values, audited).`); router.refresh(); }
        });
      }}
    >
      <section className="space-y-4 rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-foreground">Identity</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name" hint="Shown in header/footer/copyright and metadata."><Input value={values[BRAND_KEYS.displayName] ?? ""} onChange={(e)=>set(BRAND_KEYS.displayName, e.target.value)} /></Field>
          <Field label="Tagline"><Input value={values[BRAND_KEYS.tagline] ?? ""} onChange={(e)=>set(BRAND_KEYS.tagline, e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label="Description" hint="Used in footer and default SEO description fallback."><Textarea rows={3} value={values[BRAND_KEYS.description] ?? ""} onChange={(e)=>set(BRAND_KEYS.description, e.target.value)} /></Field></div>
          <Field label="Support / contact email" hint="Public footer/contact fallback. Leave empty to hide."><Input value={values[BRAND_KEYS.supportEmail] ?? ""} onChange={(e)=>set(BRAND_KEYS.supportEmail, e.target.value)} placeholder="support@example.com" /></Field>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-foreground">Logos & media</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <AssetPicker label="Primary logo" value={values[BRAND_KEYS.logoAssetId] ?? ""} onChange={(v)=>set(BRAND_KEYS.logoAssetId, v)} assets={assets} />
          <AssetPicker label="Dark-mode logo (optional)" value={values[BRAND_KEYS.logoDarkAssetId] ?? ""} onChange={(v)=>set(BRAND_KEYS.logoDarkAssetId, v)} assets={assets} />
          <AssetPicker label="Favicon image (optional)" value={values[BRAND_KEYS.faviconAssetId] ?? ""} onChange={(v)=>set(BRAND_KEYS.faviconAssetId, v)} assets={assets} />
          <AssetPicker label="Default social / OG image (optional)" value={values[BRAND_KEYS.ogImageAssetId] ?? ""} onChange={(v)=>set(BRAND_KEYS.ogImageAssetId, v)} assets={assets} />
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-foreground">Theme tokens (safe predefined)</h2>
        <p className="text-xs text-muted-foreground">Only predefined tokens are accepted. No custom CSS or arbitrary font values are stored.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Primary color">
            <select className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={values[BRAND_KEYS.primaryColor] ?? "emerald"} onChange={(e)=>set(BRAND_KEYS.primaryColor, e.target.value)}>
              {BRAND_COLOR_TOKENS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Accent color">
            <select className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={values[BRAND_KEYS.accentColor] ?? "emerald"} onChange={(e)=>set(BRAND_KEYS.accentColor, e.target.value)}>
              {BRAND_COLOR_TOKENS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Font preset">
            <select className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={values[BRAND_KEYS.fontPreset] ?? "geist"} onChange={(e)=>set(BRAND_KEYS.fontPreset, e.target.value)}>
              {BRAND_FONT_PRESETS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Default theme mode">
            <select className="h-9 rounded-md border border-border bg-background px-3 text-sm" value={values[BRAND_KEYS.themeModeDefault] ?? "dark"} onChange={(e)=>set(BRAND_KEYS.themeModeDefault, e.target.value)}>
              {BRAND_THEME_MODES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-foreground">Social links</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="X (Twitter) URL"><Input value={values[BRAND_KEYS.xUrl] ?? ""} onChange={(e)=>set(BRAND_KEYS.xUrl, e.target.value)} placeholder="https://x.com/..." /></Field>
          <Field label="YouTube URL"><Input value={values[BRAND_KEYS.youtubeUrl] ?? ""} onChange={(e)=>set(BRAND_KEYS.youtubeUrl, e.target.value)} placeholder="https://youtube.com/..." /></Field>
          <Field label="Instagram URL"><Input value={values[BRAND_KEYS.instagramUrl] ?? ""} onChange={(e)=>set(BRAND_KEYS.instagramUrl, e.target.value)} placeholder="https://instagram.com/..." /></Field>
          <Field label="Telegram URL"><Input value={values[BRAND_KEYS.telegramUrl] ?? ""} onChange={(e)=>set(BRAND_KEYS.telegramUrl, e.target.value)} placeholder="https://t.me/..." /></Field>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save brand settings"}</Button>
        <p className="text-xs text-muted-foreground">Saved values are audited. Public pages use safe fallbacks when a value is empty.</p>
      </div>
    </form>
  );
}
