import "server-only";
import { z } from "zod";

/**
 * AI provider abstraction (Phase 08) — provider-independent chat completion.
 *
 * Supported providers (all OpenAI-chat-completions protocol):
 *  - "openai": OpenAI-compatible cloud endpoint (AI_BASE_URL override allowed)
 *  - "groq":   Groq's OpenAI-compatible endpoint
 *  - "local":  any OpenAI-compatible local server (Ollama, LM Studio, vLLM…)
 *
 * Requirements implemented: server-side credentials only, timeouts,
 * bounded retry on transient failures, normalized errors, token usage
 * capture, request logging WITHOUT prompt content, and a truthful
 * "not configured" state — the journal and deterministic analytics keep
 * working when no provider is set. Streaming is deliberately NOT used: the
 * existing architecture (server actions) does not provide reliable secure
 * streaming, so responses are returned whole and persisted atomically.
 */

export const DEFAULT_MODEL: Record<"openai" | "groq" | "local", string> = {
  openai: "gpt-4o-mini",
  groq: "llama-3.1-8b-instant",
  local: "local-model",
};

const DEFAULT_BASE_URL: Record<"openai" | "groq" | "local", string> = {
  openai: "https://api.openai.com/v1",
  groq: "https://api.groq.com/openai/v1",
  local: "http://127.0.0.1:11434/v1",
};

export interface AIProviderConfig {
  provider: "openai" | "groq" | "local";
  apiKey: string | null;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature: number;
  dailyRequestLimit: number;
  monthlyTokenLimit: number | null;
}

/** Reads and validates the provider configuration from server env only. */
export function getProviderConfig(env: NodeJS.ProcessEnv = process.env): AIProviderConfig | null {
  const parsed = z
    .enum(["openai", "groq", "local"])
    .safeParse(env.AI_PROVIDER);
  if (!parsed.success) return null;
  const provider = parsed.data;
  return {
    provider,
    // Local servers may run without keys; cloud providers require one.
    apiKey: env.AI_API_KEY?.length ? env.AI_API_KEY : null,
    baseUrl: (env.AI_BASE_URL?.length ? env.AI_BASE_URL : DEFAULT_BASE_URL[provider]).replace(/\/$/, ""),
    model: env.AI_MODEL?.length ? env.AI_MODEL : DEFAULT_MODEL[provider],
    timeoutMs: env.AI_TIMEOUT_MS ? Number(env.AI_TIMEOUT_MS) : 60_000,
    maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS ? Number(env.AI_MAX_OUTPUT_TOKENS) : 1024,
    temperature: env.AI_TEMPERATURE !== undefined ? Number(env.AI_TEMPERATURE) : 0.2,
    dailyRequestLimit: env.AI_DAILY_REQUEST_LIMIT ? Number(env.AI_DAILY_REQUEST_LIMIT) : 30,
    monthlyTokenLimit: env.AI_MONTHLY_TOKEN_LIMIT ? Number(env.AI_MONTHLY_TOKEN_LIMIT) : null,
  };
}

/** Truthful, mask-safe status for the admin settings page and chat UI. */
export function getProviderStatus(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  provider: string | null;
  model: string | null;
  baseUrl: string | null;
  apiKey: "present" | "missing" | "not-required" | null;
} {
  const config = getProviderConfig(env);
  if (!config) {
    return { configured: false, provider: null, model: null, baseUrl: null, apiKey: null };
  }
  const requiresKey = config.provider !== "local";
  return {
    configured: !requiresKey || config.apiKey !== null,
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    apiKey: requiresKey ? (config.apiKey ? "present" : "missing") : "not-required",
  };
}

// ---------------------------------------------------------------------------
// Chat completion
// ---------------------------------------------------------------------------

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionResult {
  ok: true;
  content: string;
  provider: string;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}

export type AIProviderError =
  | { ok: false; code: "NOT_CONFIGURED"; message: string }
  | { ok: false; code: "TIMEOUT"; message: string }
  | { ok: false; code: "RATE_LIMITED"; message: string }
  | { ok: false; code: "PROVIDER_ERROR"; message: string };

const completionResponseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string() }).passthrough() }).passthrough())
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().int().nonnegative().optional(),
      completion_tokens: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

function normalizeHttpError(status: number, bodyText: string): AIProviderError {
  if (status === 401 || status === 403) {
    return { ok: false, code: "PROVIDER_ERROR", message: "The AI provider rejected the credentials — check the server configuration." };
  }
  if (status === 429) {
    return { ok: false, code: "RATE_LIMITED", message: "The AI provider is rate-limiting requests — try again shortly." };
  }
  if (status >= 500) {
    return { ok: false, code: "PROVIDER_ERROR", message: "The AI provider is temporarily unavailable — try again shortly." };
  }
  // Never leak raw provider bodies (may echo request fragments).
  return { ok: false, code: "PROVIDER_ERROR", message: `The AI provider returned an unexpected response (HTTP ${status}).` };
}

/**
 * One chat completion against the configured provider. Bounded retries (1
 * extra attempt on transient failures), hard timeout via AbortController,
 * and normalized, prompt-free errors.
 */
export async function completeChat(
  messages: ChatMessage[],
  options: {
    env?: NodeJS.ProcessEnv;
    maxOutputTokens?: number;
    temperature?: number;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<ChatCompletionResult | AIProviderError> {
  const config = getProviderConfig(options.env);
  if (!config) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message: "No AI provider is configured on this deployment — set AI_PROVIDER and AI_API_KEY (server-side).",
    };
  }
  if (config.provider !== "local" && !config.apiKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message: "The AI provider requires an API key which is not configured on this deployment.",
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const started = Date.now();
  let lastError: AIProviderError | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      const response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          temperature: options.temperature ?? config.temperature,
          max_tokens: options.maxOutputTokens ?? config.maxOutputTokens,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        lastError = normalizeHttpError(response.status, await response.text().catch(() => ""));
        if (lastError.code === "PROVIDER_ERROR" && !String((lastError as { message: string }).message).includes("credentials")) {
          continue; // transient provider failure → one retry
        }
        return lastError;
      }
      const parsedBody = completionResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsedBody.success) {
        return { ok: false, code: "PROVIDER_ERROR", message: "The AI provider returned a malformed response." };
      }
      return {
        ok: true,
        content: parsedBody.data.choices[0]!.message.content,
        provider: config.provider,
        model: config.model,
        inputTokens: parsedBody.data.usage?.prompt_tokens ?? null,
        outputTokens: parsedBody.data.usage?.completion_tokens ?? null,
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return { ok: false, code: "TIMEOUT", message: "The AI provider took too long to respond — try again." };
      }
      lastError = { ok: false, code: "PROVIDER_ERROR", message: "The AI provider could not be reached — check connectivity." };
      // Network errors: retry once, then fail.
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return lastError ?? { ok: false, code: "PROVIDER_ERROR", message: "The AI provider request failed." };
}
