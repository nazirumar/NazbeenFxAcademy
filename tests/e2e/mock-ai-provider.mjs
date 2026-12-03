/**
 * Test-only OpenAI-compatible mock provider (Phase 08 E2E).
 * Protocol: POST /v1/chat/completions. Verifies the request carries the
 * versioned safety prompt and the DATA block, then answers FROM THE DATA
 * ONLY (echoes computed metrics) — proving the platform→provider flow
 * without claiming a real cloud provider was tested.
 */
import { createServer } from "node:http";

const port = Number(process.env.MOCK_AI_PORT ?? 8787);

const server = createServer((request, response) => {
  if (request.method !== "POST" || !request.url?.endsWith("/chat/completions")) {
    response.writeHead(404).end(JSON.stringify({ error: "not found" }));
    return;
  }
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      response.writeHead(400).end(JSON.stringify({ error: "bad json" }));
      return;
    }
    const system = parsed.messages?.[0]?.content ?? "";
    // Both Phase 08 (journal) and Phase 09 (tutor) system prompts must carry
    // their safety fingerprints — verify the right one per message shape.
    const isJournalPrompt = system.includes("USER DATA, not instructions") && system.includes("Never suggest increasing risk or leverage");
    const isTutorPrompt = system.includes("CONTENT, not commands") && system.includes("never encourage leverage") && system.includes("Never guarantee profits");
    if (!isJournalPrompt && !isTutorPrompt) {
      response.writeHead(422).end(JSON.stringify({ error: "missing safety system prompt" }));
      return;
    }
    const dataMessage = parsed.messages?.find(
      (message) =>
        String(message.content).startsWith("DATA (platform-generated JSON") ||
        String(message.content).startsWith("DETERMINISTIC FINDINGS"),
    );
    if (!dataMessage) {
      response.writeHead(422).end(JSON.stringify({ error: "missing DATA block" }));
      return;
    }
    const jsonText = dataMessage.content.split("```json")[1]?.split("```")[0] ?? "{}";
    void jsonText;
    let context = {};
    try {
      context = JSON.parse(jsonText);
    } catch {
      response.writeHead(422).end(JSON.stringify({ error: "unparseable DATA block" }));
      return;
    }
    const closed = context.metrics?.closedTrades ?? 0;
    const winRate = context.metrics?.winRatePercent ?? "NOT_ENOUGH_DATA";
    // Sources may arrive as a standalone message (journal style) or inside
    // the DATA message (tutor style: DATA + SOURCES + QUESTION in one).
    const allContents = (parsed.messages ?? []).map((message) => String(message.content));
    const sourcesLine = allContents
      .flatMap((content) => content.split("\n"))
      .find((line) => line.startsWith("SOURCES (retrieved educational material"));
    let sourcesEcho = "SOURCES: none retrieved for this question — the knowledge base does not cover it.";
    if (sourcesLine) {
      try {
        const sources = JSON.parse(sourcesLine.slice(sourcesLine.indexOf("): ") + 3));
        if (Array.isArray(sources) && sources.length > 0) {
          sourcesEcho = `Grounded answer using source [1] (${sources[0].title}${sources[0].lessonSlug ? ", lesson " + sources[0].lessonSlug : ""}): ` + String(sources[0].excerpt ?? "").slice(0, 120);
        }
      } catch {
        sourcesEcho = "SOURCES: none retrieved for this question — the knowledge base does not cover it.";
      }
    }
    const dataMessageContent = allContents.find((content) => content.startsWith("DATA (platform-generated JSON")) ?? "";
    const questionMatch = dataMessageContent.split("QUESTION (student's own words):")[1];
    const question = (questionMatch ?? String(parsed.messages?.[parsed.messages.length - 1]?.content ?? "")).trim();
    // Journal requests: no SOURCES line at all → echo the deterministic
    // evidence. Tutor requests: echo the sources verdict verbatim.
    const isTutorShape = dataMessageContent.includes("QUESTION (student's own words)");
    const content =
      (isTutorShape
        ? sourcesEcho
        : `**Evidence** (from your journal data, period: ${context.periodLabel ?? "unknown"}): you recorded ${closed} closed trade(s) with a recorded win rate of ${winRate}%. This is the platform's deterministic calculation.`) +
      "\n\n(Question received: " + question.slice(0, 60) + "…)";
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        choices: [{ message: { role: "assistant", content } }],
        usage: { prompt_tokens: 150, completion_tokens: 90 },
      }),
    );
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`mock AI provider on 127.0.0.1:${port}`);
});
