"use client";

import { useCallback, useEffect, useRef } from "react";
import type { ReactNode } from "react";

/**
 * Resumes and saves media playback position through the existing access-checked
 * /api/lessons/[lessonId]/playback route. Only enabled for enrolled students;
 * throttled to one write per 10 seconds of playback.
 */
export function MediaResume({
  kind,
  src,
  title,
  lessonId,
  initialSeconds = 0,
  enabled = false,
}: {
  kind: "video" | "audio";
  src: string;
  title: string;
  lessonId: string;
  initialSeconds?: number | null;
  enabled?: boolean;
}) {
  const elementRef = useRef<HTMLMediaElement | null>(null);
  const lastSavedRef = useRef(0);
  const setRef = useCallback((element: HTMLMediaElement | null) => {
    elementRef.current = element;
  }, []);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;

    const onLoaded = () => {
      if (!enabled || !initialSeconds || initialSeconds <= 0) return;
      const duration = element.duration;
      if (Number.isFinite(duration) && initialSeconds >= duration - 2) return;
      try {
        element.currentTime = initialSeconds;
        lastSavedRef.current = initialSeconds;
      } catch {
        // Some browsers block seeking until the full media is buffered.
      }
    };

    const save = () => {
      if (!enabled) return;
      const seconds = Math.floor(element.currentTime);
      if (!Number.isFinite(seconds) || seconds < 0 || Math.abs(seconds - lastSavedRef.current) < 10) return;
      lastSavedRef.current = seconds;
      void fetch(`/api/lessons/${lessonId}/playback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId, seconds }),
      }).catch(() => undefined);
    };

    element.addEventListener("loadedmetadata", onLoaded);
    element.addEventListener("timeupdate", save);
    element.addEventListener("pause", save);
    return () => {
      element.removeEventListener("loadedmetadata", onLoaded);
      element.removeEventListener("timeupdate", save);
      element.removeEventListener("pause", save);
      save();
    };
  }, [enabled, initialSeconds, lessonId]);

  const fallback: ReactNode = `Your browser does not support embedded ${kind}.`;
  if (kind === "video") {
    return (
      <video ref={setRef} controls preload="metadata" className="aspect-video w-full rounded-xl border border-border bg-black" aria-label={`Video: ${title}`}>
        <source src={src} />
        {fallback}
      </video>
    );
  }
  return (
    <audio ref={setRef} controls preload="metadata" className="w-full" aria-label={`Audio: ${title}`}>
      <source src={src} />
      {fallback}
    </audio>
  );
}
