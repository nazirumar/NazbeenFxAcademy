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

type KnownProvider = "openai" | "groq" | "local" | "neon";

export interface AIProviderConfig {
  provider: KnownProvider;
  apiKey: string | null;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  maxOutputTokens: number;
  temperature: number;
  dailyRequestLimit: number;
  monthlyTokenLimit: number | null;
  /** Optional fallback tried when the primary provider is unavailable/rate-limited. */
  fallback: Omit<AIProviderConfig, "dailyRequestLimit" | "monthlyTokenLimit" | "fallback"> | null;
}

function parseProviderName(value: string | undefined): "openai" | "groq" | "local" | "neon" | null {
  const parsed = z.enum(["openai", "groq", "local", "neon"]).safeParse(value);
  return parsed.success ? parsed.data : null;
}

function baseUrlFor(provider: KnownProvider, env: NodeJS.ProcessEnv): string | null {
  if (provider === "neon")
    return env.NEON_AI_GATEWAY_BASE_URL?.length ? env.NEON_AI_GATEWAY_BASE_URL : null;
  return DEFAULT_BASE_URL[provider];
}

function defaultModel(provider: KnownProvider): string {
  return provider === "neon" ? "gpt-5-mini" : DEFAULT_MODEL[provider];
}

function buildFallback(env: NodeJS.ProcessEnv) {
  const fallbackProvider = parseProviderName(env.AI_FALLBACK_PROVIDER);
  if (!fallbackProvider || fallbackProvider === "neon") return null;
  const base = env.AI_FALLBACK_BASE_URL?.length
    ? env.AI_FALLBACK_BASE_URL
    : baseUrlFor(fallbackProvider, env);
  if (!base) return null;
  const fallbackApiKey = env.AI_FALLBACK_API_KEY?.length
    ? env.AI_FALLBACK_API_KEY
    : fallbackProvider === "groq"
      ? (env.GROQ_API_KEY ?? null)
      : fallbackProvider === "openai"
        ? (env.OPENAI_API_KEY ?? null)
        : null;
  return {
    provider: fallbackProvider,
    apiKey: fallbackApiKey,
    baseUrl: base.replace(/\/$/, ""),
    model: env.AI_FALLBACK_MODEL?.length ? env.AI_FALLBACK_MODEL : defaultModel(fallbackProvider),
    timeoutMs: env.AI_TIMEOUT_MS ? Number(env.AI_TIMEOUT_MS) : 60_000,
    maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS ? Number(env.AI_MAX_OUTPUT_TOKENS) : 1024,
    temperature: env.AI_TEMPERATURE !== undefined ? Number(env.AI_TEMPERATURE) : 0.2,
  } as Omit<AIProviderConfig, "dailyRequestLimit" | "monthlyTokenLimit" | "fallback">;
}

/** Reads and validates the provider configuration from server env only. */
export function getProviderConfig(env: NodeJS.ProcessEnv = process.env): AIProviderConfig | null {
  const provider = parseProviderName(env.AI_PROVIDER);
  if (!provider) return null;

  const explicitBase = env.AI_BASE_URL?.length ? env.AI_BASE_URL : null;
  const baseUrl = (explicitBase ?? baseUrlFor(provider, env))?.replace(/\/$/, "");
  if (!baseUrl) return null;

  const apiKey =
    provider === "neon"
      ? env.AI_API_KEY?.length
        ? env.AI_API_KEY
        : (env.NEON_AI_GATEWAY_TOKEN ?? null)
      : env.AI_API_KEY?.length
        ? env.AI_API_KEY
        : provider === "groq"
          ? (env.GROQ_API_KEY ?? null)
          : provider === "openai"
            ? (env.OPENAI_API_KEY ?? null)
            : null;

  return {
    provider,
    apiKey,
    baseUrl,
    model: env.AI_MODEL?.length ? env.AI_MODEL : defaultModel(provider),
    timeoutMs: env.AI_TIMEOUT_MS ? Number(env.AI_TIMEOUT_MS) : 60_000,
    maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS ? Number(env.AI_MAX_OUTPUT_TOKENS) : 1024,
    temperature: env.AI_TEMPERATURE !== undefined ? Number(env.AI_TEMPERATURE) : 0.2,
    dailyRequestLimit: env.AI_DAILY_REQUEST_LIMIT ? Number(env.AI_DAILY_REQUEST_LIMIT) : 30,
    monthlyTokenLimit: env.AI_MONTHLY_TOKEN_LIMIT ? Number(env.AI_MONTHLY_TOKEN_LIMIT) : null,
    fallback: buildFallback(env),
  };
}

/** Truthful, mask-safe status for the admin settings page and chat UI. */
export function getProviderStatus(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  provider: string | null;
  model: string | null;
  baseUrl: string | null;
  apiKey: "present" | "missing" | "not-required" | null;
  fallback: "present" | "missing" | null;
} {
  const config = getProviderConfig(env);
  if (!config) {
    return {
      configured: false,
      provider: null,
      model: null,
      baseUrl: null,
      apiKey: null,
      fallback: null,
    };
  }
  const requiresKey = config.provider !== "local";
  const primaryUsable = !requiresKey || config.apiKey !== null;
  const fallbackRequiresKey = config.fallback ? config.fallback.provider !== "local" : false;
  const fallbackUsable = Boolean(
    config.fallback && (!fallbackRequiresKey || config.fallback.apiKey !== null),
  );
  return {
    configured: primaryUsable || fallbackUsable,
    provider: config.provider,
    model: config.model,
    baseUrl: config.baseUrl,
    apiKey: requiresKey ? (config.apiKey ? "present" : "missing") : "not-required",
    fallback: config.fallback
      ? fallbackRequiresKey
        ? config.fallback.apiKey
          ? "present"
          : "missing"
        : "present"
      : null,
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

function normalizeHttpError(status: number): AIProviderError {
  if (status === 401 || status === 403) {
    return {
      ok: false,
      code: "PROVIDER_ERROR",
      message: "The AI provider rejected the credentials — check the server configuration.",
    };
  }
  if (status === 429) {
    return {
      ok: false,
      code: "RATE_LIMITED",
      message: "The AI provider is rate-limiting requests — try again shortly.",
    };
  }
  if (status >= 500) {
    return {
      ok: false,
      code: "PROVIDER_ERROR",
      message: "The AI provider is temporarily unavailable — try again shortly.",
    };
  }
  // Never leak raw provider bodies (may echo request fragments).
  return {
    ok: false,
    code: "PROVIDER_ERROR",
    message: `The AI provider returned an unexpected response (HTTP ${status}).`,
  };
}

type CompletionConfig = Pick<
  AIProviderConfig,
  "provider" | "apiKey" | "baseUrl" | "model" | "timeoutMs" | "maxOutputTokens" | "temperature"
>;

/** One provider attempt loop: 2 tries for transient provider failures. */
async function attemptCompletion(
  config: CompletionConfig,
  messages: ChatMessage[],
  options: { maxOutputTokens?: number; temperature?: number },
  fetchImpl: typeof fetch,
  started: number,
): Promise<ChatCompletionResult | AIProviderError> {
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
        // Drain the body so the connection can be reused; never surface it.
        await response.text().catch(() => "");
        lastError = normalizeHttpError(response.status);
        if (
          lastError.code === "PROVIDER_ERROR" &&
          !String((lastError as { message: string }).message).includes("credentials")
        ) {
          continue; // transient provider failure → one retry
        }
        return lastError;
      }
      const parsedBody = completionResponseSchema.safeParse(
        await response.json().catch(() => null),
      );
      if (!parsedBody.success) {
        return {
          ok: false,
          code: "PROVIDER_ERROR",
          message: "The AI provider returned a malformed response.",
        };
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
        return {
          ok: false,
          code: "TIMEOUT",
          message: "The AI provider took too long to respond — try again.",
        };
      }
      lastError = {
        ok: false,
        code: "PROVIDER_ERROR",
        message: "The AI provider could not be reached — check connectivity.",
      };
      // Network errors: retry once, then fail.
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return (
    lastError ?? { ok: false, code: "PROVIDER_ERROR", message: "The AI provider request failed." }
  );
}

/**
 * One chat completion against the configured provider — with an optional,
 * server-only fallback provider (e.g. Neon AI Gateway primary, Groq fallback).
 * Bounded retries, hard timeout via AbortController, and normalized,
 * prompt-free errors.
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
      message:
        "No AI provider is configured on this deployment — set AI_PROVIDER and AI_API_KEY (server-side).",
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const started = Date.now();
  const primaryUsable = config.provider === "local" || Boolean(config.apiKey);
  const fallbackUsable =
    config.fallback != null &&
    (config.fallback.provider === "local" || Boolean(config.fallback.apiKey));

  if (!primaryUsable) {
    if (fallbackUsable && config.fallback) {
      return attemptCompletion(config.fallback, messages, options, fetchImpl, started);
    }
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message: "The AI provider requires an API key which is not configured on this deployment.",
    };
  }

  const primary = await attemptCompletion(config, messages, options, fetchImpl, started);
  if (primary.ok || !fallbackUsable || !config.fallback) return primary;

  const secondary = await attemptCompletion(config.fallback, messages, options, fetchImpl, started);
  return secondary.ok ? secondary : primary;
}
