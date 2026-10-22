// Fix 6: the report's "If they call back" card. Turns the call goal (English) into one or two
// short German sentences the user can read out if the business calls them back.

export async function POST(request: Request) {
  const { goal } = (await request.json().catch(() => ({}))) as { goal?: string };
  const text = String(goal ?? "").trim().slice(0, 500);
  if (!text) return Response.json({ error: "No goal." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "No translator." }, { status: 503 });
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_TRANSLATE_MODEL || "claude-haiku-5-5",
        max_tokens: 200,
        system:
          "Rewrite the user's goal for a phone call as one or two short, polite German sentences the user can read out themselves, " +
          "in the first person (for example \"Ich wollte fragen, was eine Gel-Maniküre kostet.\"). Simple words, no em dashes. " +
          "Use only what the goal says. Reply with the German only, no quotes or notes.",
        messages: [{ role: "user", content: text }],
      }),
    });
    if (!res.ok) throw new Error(`Claude said ${res.status}`);
    const data = (await res.json()) as { content: { type: string; text?: string }[] };
    const german = data.content.filter((c) => c.type === "text").map((c) => c.text).join("").replace(/^["“]|["”]$/g, "").trim();
    return Response.json({ german });
  } catch (err) {
    console.error("[callback-line]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Couldn't write it." }, { status: 502 });
  }
}
