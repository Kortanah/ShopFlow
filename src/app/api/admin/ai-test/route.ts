import { requireAdmin, jsonError } from "@/lib/auth";
import { getAiSettings } from "@/lib/agent";
import { decryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { callCustomLLM, type HistoryMessage, type Wire } from "@/lib/ai-providers";

// Route reads session/DB — never cache.
export const dynamic = "force-dynamic";

/**
 * Real AI connectivity test with the SAVED provider configuration.
 * Sends one short prompt through the exact same code path the agent uses.
 */
export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return jsonError("Not found.", 404);
  const body = await req.json().catch(() => ({}));
  const prompt = String(body?.prompt ?? "Reply with exactly: ShopFlow AI connection works.").slice(0, 500);

  const settings = await getAiSettings();
  const started = Date.now();

  try {
    if (settings.provider === "built-in") {
      const { default: ZAI } = await import("z-ai-web-dev-sdk");
      const zai = await ZAI.create();
      const completion = await zai.chat.completions.create({
        model: settings.model as never,
        messages: [
          { role: "assistant", content: "You are a connectivity probe for the ShopFlow platform. Answer briefly." },
          { role: "user", content: prompt },
        ],
        thinking: { type: "disabled" },
      });
      const reply = completion.choices[0]?.message?.content ?? "";
      return Response.json({ ok: true, provider: "built-in", model: settings.model, ms: Date.now() - started, reply });
    }

    const row = await db.systemSetting.findUnique({ where: { key: "ai" } });
    const apiKey = await decryptSecret(row ? ((JSON.parse(row.value) as { apiKey?: string | null }).apiKey ?? null) : null);
    const result = await callCustomLLM({
      wire: (settings.wire ?? "openai") as Wire,
      baseUrl: settings.baseUrl,
      apiKey: apiKey ?? "",
      model: settings.model,
      system: "You are a connectivity probe for the ShopFlow platform. Answer briefly.",
      history: [{ role: "user", content: prompt } as HistoryMessage],
    });
    if (!result.ok) return Response.json({ ok: false, provider: settings.provider, model: settings.model, error: result.error }, { status: 502 });
    return Response.json({ ok: true, provider: settings.provider, model: settings.model, ms: Date.now() - started, reply: result.content });
  } catch (err) {
    return Response.json(
      { ok: false, provider: settings.provider, model: settings.model, error: err instanceof Error ? err.message : "AI call failed" },
      { status: 502 }
    );
  }
}
