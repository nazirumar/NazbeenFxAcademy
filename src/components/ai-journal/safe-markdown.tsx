import type { ReactNode } from "react";

/**
 * Safe minimal Markdown renderer (Phase 08) — pure React elements, NO HTML
 * injection (no dangerouslySetInnerHTML). Supports the subset the assistant
 * is instructed to use: headings (#, ##, ###), bold **…**, inline code
 * `…`, fenced code blocks, unordered/ordered lists, and paragraphs.
 * Everything else renders as plain text.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(<strong key={`${keyPrefix}-b${index}`}>{token.slice(2, -2)}</strong>);
    } else {
      nodes.push(<code key={`${keyPrefix}-c${index}`} className="rounded bg-secondary px-1 py-0.5 text-[0.85em]">{token.slice(1, -1)}</code>);
    }
    lastIndex = match.index + token.length;
    index += 1;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

export function SafeMarkdown({ content }: { content: string }) {
  const blocks = content.split(/\n\n+/);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-foreground">
      {blocks.map((block, blockIndex) => {
        const lines = block.split("\n");
        const first = lines[0] ?? "";
        if (first.startsWith("```")) {
          return (
            <pre key={blockIndex} className="overflow-x-auto rounded-lg border border-border bg-secondary/60 p-3 text-xs">
              <code>{lines.slice(1).join("\n").replace(/```$/, "")}</code>
            </pre>
          );
        }
        if (/^#{1,3}\s/.test(first)) {
          const level = first.match(/^#+/)![0].length;
          const text = first.replace(/^#+\s/, "");
          if (level === 1) return <h3 key={blockIndex} className="text-base font-semibold text-foreground">{renderInline(text, `h${blockIndex}`)}</h3>;
          if (level === 2) return <h4 key={blockIndex} className="text-sm font-semibold text-foreground">{renderInline(text, `h${blockIndex}`)}</h4>;
          return <h5 key={blockIndex} className="text-sm font-medium text-muted-foreground">{renderInline(text, `h${blockIndex}`)}</h5>;
        }
        if (lines.every((line) => line.trim() === "" || /^[-*]\s/.test(line.trim())) && lines.some((line) => /^[-*]\s/.test(line.trim()))) {
          return (
            <ul key={blockIndex} className="ml-4 list-disc space-y-1">
              {lines.filter((line) => /^[-*]\s/.test(line.trim())).map((line, itemIndex) => (
                <li key={itemIndex}>{renderInline(line.trim().slice(2), `l${blockIndex}-${itemIndex}`)}</li>
              ))}
            </ul>
          );
        }
        if (lines.every((line) => line.trim() === "" || /^\d+\.\s/.test(line.trim())) && lines.some((line) => /^\d+\.\s/.test(line.trim()))) {
          return (
            <ol key={blockIndex} className="ml-4 list-decimal space-y-1">
              {lines.filter((line) => /^\d+\.\s/.test(line.trim())).map((line, itemIndex) => (
                <li key={itemIndex}>{renderInline(line.trim().replace(/^\d+\.\s/, ""), `o${blockIndex}-${itemIndex}`)}</li>
              ))}
            </ol>
          );
        }
        return <p key={blockIndex}>{renderInline(block, `p${blockIndex}`)}</p>;
      })}
    </div>
  );
}
