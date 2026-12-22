import { PlayCircle, FileText, Headphones, File, Frame, Radio, ListChecks } from "lucide-react";
import type { ComponentType } from "react";
import type { LessonType } from "@prisma/client";
import { resolveMedia } from "@/lib/media";
import { MediaResume } from "@/components/courses/media-resume";

const ICONS: Record<LessonType, ComponentType<{ className?: string }>> = {
  VIDEO: PlayCircle,
  ARTICLE: FileText,
  PDF: File,
  AUDIO: Headphones,
  QUIZ: ListChecks,
  EMBED: Frame,
  LIVE: Radio,
};

export function LessonTypeIcon({ type, className }: { type: LessonType | string; className?: string }) {
  const Icon = ICONS[type as LessonType] ?? FileText;
  return <Icon className={className ?? "size-4"} aria-hidden="true" />;
}

/** Renders the lesson's media reference through the safe media resolver. */
export function LessonMedia({
  type,
  videoUrl,
  audioUrl,
  embedUrl,
  sourceUrl,
  title,
  lessonId,
  initialSeconds,
  resumeEnabled,
}: {
  type: LessonType | string;
  videoUrl: string | null;
  audioUrl: string | null;
  embedUrl: string | null;
  sourceUrl: string | null;
  title: string;
  lessonId?: string;
  initialSeconds?: number | null;
  resumeEnabled?: boolean;
}) {
  const rawUrl = type === "VIDEO" ? videoUrl : type === "AUDIO" ? audioUrl : type === "EMBED" ? embedUrl : type === "PDF" ? sourceUrl : null;
  const kind = (type === "PDF" ? "PDF" : (type as "VIDEO" | "AUDIO" | "EMBED")) as "VIDEO" | "AUDIO" | "PDF" | "EMBED";
  const media = resolveMedia(kind, rawUrl);

  if (type === "ARTICLE" || type === "QUIZ" || type === "LIVE") {
    return type === "LIVE" ? (
      <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
        Live sessions are scheduled when cohorts open — this lesson currently has no scheduled live event.
      </p>
    ) : null;
  }

  switch (media.renderer) {
    case "native-video":
      return lessonId ? (
        <MediaResume
          kind="video"
          src={media.url ?? ""}
          title={title}
          lessonId={lessonId}
          initialSeconds={initialSeconds}
          enabled={resumeEnabled}
        />
      ) : (
        <video controls preload="metadata" className="aspect-video w-full rounded-xl border border-border bg-black" aria-label={`Video: ${title}`}>
          <source src={media.url ?? ""} />
          Your browser does not support embedded video.
        </video>
      );
    case "native-audio":
      return lessonId ? (
        <MediaResume
          kind="audio"
          src={media.url ?? ""}
          title={title}
          lessonId={lessonId}
          initialSeconds={initialSeconds}
          enabled={resumeEnabled}
        />
      ) : (
        <audio controls preload="metadata" className="w-full" aria-label={`Audio: ${title}`}>
          <source src={media.url ?? ""} />
          Your browser does not support embedded audio.
        </audio>
      );
    case "embed-iframe":
      return (
        <iframe
          src={media.url ?? ""}
          title={`Embedded content: ${title}`}
          className="aspect-video w-full rounded-xl border border-border"
          allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation"
          loading="lazy"
        />
      );
    case "document-link":
      return (
        <a
          href={media.url ?? "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2.5 text-sm font-medium text-primary outline-none hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary"
        >
          <File className="size-4" aria-hidden="true" />
          Open document: {title}
        </a>
      );
    default:
      return (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          Media reference missing or unsupported for this lesson — the text content below still applies.
        </p>
      );
  }
}
