/** Mock OpenAI-compatible provider — proves the custom-provider wire adapter end-to-end. */
Bun.serve({
  port: 8901,
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
      const auth = req.headers.get("authorization") ?? "";
      const body = (await req.json()) as { model?: string; messages?: { role: string; content: string }[] };
      return Response.json({
        id: "chatcmpl-mock",
        model: body.model,
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: `MOCK-OK model=${body.model} saw_system=${body.messages?.[0]?.content?.slice(0, 30)} auth=${auth.startsWith("Bearer sk-test") ? "valid" : "missing"}`,
            },
            finish_reason: "stop",
          },
        ],
      });
    }
    return Response.json({ error: "not found" }, { status: 404 });
  },
});
console.log("mock provider on :8901");
