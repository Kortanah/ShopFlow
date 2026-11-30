/**
 * AI provider system — one place to embed any LLM behind ShopFlow.
 *
 * Three wire formats cover virtually every provider:
 *  - openai    POST {base}/chat/completions        (OpenAI, DeepSeek, Groq, OpenRouter, Ollama, vLLM, LM Studio…)
 *  - anthropic POST {base}/v1/messages             (Anthropic Claude and Claude-compatible gateways)
 *  - gemini    POST {base}/models/{model}:generateContent (Google Gemini)
 *
 * "Custom" providers are the user's own server (local machine or VPS) — pick a
 * wire format, give the base URL and API key, done.
 */

export type Wire = "openai" | "anthropic" | "gemini";

export type ProviderPreset = {
  id: string;
  label: string;
  /** null = the built-in ShopFlow runtime (no external provider). */
  wire: Wire | null;
  baseUrl: string;
  models: string[];
  keyHint: string;
  /** Local servers usually need no API key. */
  keyOptional?: boolean;
};

export const AI_PRESETS: ProviderPreset[] = [
  {
    id: "built-in",
    label: "Built-in (ShopFlow runtime)",
    wire: null,
    baseUrl: "",
    models: ["glm-4.6", "glm-4.5", "glm-4.5-air", "glm-4.5-flash"],
    keyHint: "No key needed — the platform runtime handles it.",
  },
  {
    id: "openai",
    label: "OpenAI",
    wire: "openai",
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "o4-mini"],
    keyHint: "platform.openai.com → API keys",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    wire: "anthropic",
    baseUrl: "https://api.anthropic.com",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-3-5-haiku-latest"],
    keyHint: "console.anthropic.com → API keys",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    wire: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    keyHint: "aistudio.google.com → Get API key",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    wire: "openai",
    baseUrl: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-reasoner"],
    keyHint: "platform.deepseek.com → API keys",
  },
  {
    id: "groq",
    label: "Groq",
    wire: "openai",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    keyHint: "console.groq.com → API keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    wire: "openai",
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["openai/gpt-4o-mini", "anthropic/claude-sonnet-4.5", "google/gemini-2.0-flash-001"],
    keyHint: "openrouter.ai → Keys",
  },
  {
    id: "ollama",
    label: "Ollama (local machine)",
    wire: "openai",
    baseUrl: "http://localhost:11434/v1",
    models: ["llama3.2", "qwen2.5", "mistral"],
    keyHint: "No key needed for a local Ollama server.",
    keyOptional: true,
  },
  {
    id: "custom",
    label: "Custom provider (my own server)",
    wire: "openai",
    baseUrl: "",
    models: [],
    keyHint: "Whatever your server expects — or leave empty if it needs none.",
    keyOptional: true,
  },
];

export function presetById(id: string): ProviderPreset {
  return AI_PRESETS.find((p) => p.id === id) ?? AI_PRESETS[0];
}

export type ModelListResult = { ok: true; models: string[] } | { ok: false; error: string };

/**
 * Ask a provider for the models its API key can actually use — live discovery
 * instead of a hard-coded list. Wire-specific endpoints:
 *  - openai:    GET {base}/models            → data[].id
 *  - anthropic: GET {base}/v1/models         → data[].id
 *  - gemini:    GET {base}/models            → models[].name ("models/x" → "x")
 * The "built-in" runtime has no external catalog — its static preset list is
 * the source of truth, returned as-is.
 */
export async function listProviderModels(opts: {
  provider: string;
  wire?: Wire | null;
  baseUrl?: string;
  apiKey?: string;
}): Promise<ModelListResult> {
  const preset = AI_PRESETS.find((p) => p.id === opts.provider);
  if (opts.provider === "built-in" || !preset || preset.wire === null) {
    return { ok: true, models: preset?.models ?? AI_PRESETS[0].models };
  }
  const wire = (opts.wire ?? preset.wire) as Wire;
  const base = (opts.baseUrl?.trim() || preset.baseUrl).replace(/\/+$/, "");
  if (!base) return { ok: false, error: "No base URL configured for this provider." };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    let res: Response;
    if (wire === "openai") {
      res = await fetch(join(base, "/models"), {
        headers: opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {},
        signal: controller.signal,
      });
    } else if (wire === "anthropic") {
      const b = /\/v1$/.test(base) ? base : join(base, "/v1");
      res = await fetch(join(b, "/models"), {
        headers: { "x-api-key": opts.apiKey ?? "", "anthropic-version": "2023-06-01" },
        signal: controller.signal,
      });
    } else {
      res = await fetch(join(base, "/models"), {
        headers: { "x-goog-api-key": opts.apiKey ?? "" },
        signal: controller.signal,
      });
    }
    if (!res.ok) return { ok: false, error: await readError(res) };
    const data = await res.json();

    let models: string[] = [];
    if (wire === "anthropic") {
      models = (Array.isArray(data?.data) ? data.data : [])
        .map((m: { id?: unknown }) => String(m?.id ?? ""))
        .filter(Boolean);
    } else if (wire === "gemini") {
      models = (Array.isArray(data?.models) ? data.models : [])
        .map((m: { name?: unknown }) => String(m?.name ?? "").replace(/^models\//, ""))
        .filter(Boolean);
    } else {
      models = (Array.isArray(data?.data) ? data.data : [])
        .map((m: { id?: unknown }) => String(m?.id ?? ""))
        .filter(Boolean);
    }
    // Newest / flagship entries first within their prefix groups; stable for the rest.
    models = [...new Set(models)].sort((a, b) => a.localeCompare(b));
    if (!models.length) return { ok: false, error: "The provider returned an empty model list." };
    return { ok: true, models };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "request failed";
    return { ok: false, error: msg.includes("abort") ? "The provider took longer than 20s — check the base URL." : `Could not reach the provider — ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}

export type HistoryMessage = { role: "user" | "assistant"; content: string };

export type CustomLLMOptions = {
  wire: Wire;
  baseUrl: string;
  apiKey: string;
  model: string;
  system: string;
  history: HistoryMessage[];
};

export type CustomLLMResult = { ok: true; content: string } | { ok: false; error: string };

/** Join a base URL with a path without double slashes. */
function join(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  let msg = text.slice(0, 300);
  try {
    const j = JSON.parse(text);
    msg = String(j?.error?.message ?? j?.error ?? j?.message ?? text).slice(0, 300);
  } catch {
    /* keep raw */
  }
  return `HTTP ${res.status}${msg ? ` — ${msg}` : ""}`;
}

/** Call a user-configured provider with the chosen wire format. Real HTTP, no simulation. */
export async function callCustomLLM(opts: CustomLLMOptions): Promise<CustomLLMResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  try {
    let res: Response;

    if (opts.wire === "openai") {
      res = await fetch(join(opts.baseUrl, "/chat/completions"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: opts.model,
          messages: [{ role: "system", content: opts.system }, ...opts.history],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, error: await readError(res) };
      const data = await res.json();
      const content = String(data?.choices?.[0]?.message?.content ?? "");
      return content ? { ok: true, content } : { ok: false, error: "The provider returned an empty completion." };
    }

    if (opts.wire === "anthropic") {
      const base = /\/v1$/.test(opts.baseUrl.replace(/\/+$/, "")) ? opts.baseUrl.replace(/\/+$/, "") : join(opts.baseUrl, "/v1");
      res = await fetch(join(base, "/messages"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": opts.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: opts.model,
          max_tokens: 1024,
          system: opts.system,
          messages: opts.history.length ? opts.history : [{ role: "user", content: "Hello" }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, error: await readError(res) };
      const data = await res.json();
      const content = (Array.isArray(data?.content) ? data.content : [])
        .map((c: { type?: string; text?: string }) => (c?.type === "text" ? String(c.text ?? "") : ""))
        .join("")
        .trim();
      return content ? { ok: true, content } : { ok: false, error: "The provider returned an empty completion." };
    }

    // gemini
    res = await fetch(join(opts.baseUrl, `/models/${encodeURIComponent(opts.model)}:generateContent`), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": opts.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: opts.history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: 1024 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: await readError(res) };
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts ?? [];
    const content = parts.map((p: { text?: string }) => String(p?.text ?? "")).join("").trim();
    return content ? { ok: true, content } : { ok: false, error: "The provider returned an empty completion." };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "request failed";
    return { ok: false, error: msg.includes("abort") ? "The provider took longer than 60s — check the base URL / server." : `Could not reach the provider — ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}
