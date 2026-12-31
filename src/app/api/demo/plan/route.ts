// After a spoken demo briefing: reads its transcript from ElevenLabs and returns the times the
// visitor gave. Only works with a real demo conversation, so nobody can use it to reach Claude.

import { berlinToday } from "@/lib/dates";
import { DEMO_AGENT_ID, readWishes, validSlots } from "@/lib/demo-briefing";
import { requireEnv } from "@/lib/proof/config";
import type { Wishes } from "@/lib/sample-call";

type Conversation = { agent_id?: string; status?: string; transcript?: Array<{ role?: string; message?: string | null }> };

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown; current?: { slots?: unknown; fallback?: unknown } | null };
  const id = String(body.id ?? "");
  // The plan they came back to change, if any. Checked like everything else from the browser.
  const slots = validSlots(body.current?.slots, berlinToday());
  const current: Wishes | null = slots.length ? { slots, fallback: body.current?.fallback === "earliest" ? "earliest" : "check" } : null;
  if (!/^[\w-]{6,80}$/.test(id)) return Response.json({ error: "Missing conversation id." }, { status: 400 });
  try {
    requireEnv(["ELEVENLABS_API_KEY", "ANTHROPIC_API_KEY"]);
    const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${id}`, {
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return Response.json({ status: "processing" });
    if (!res.ok) throw new Error(`ElevenLabs said ${res.status}`);
    const data = (await res.json()) as Conversation;
    // Only demo briefings, never a real briefing or phone call.
    if (data.agent_id !== DEMO_AGENT_ID) return Response.json({ error: "Not a demo briefing." }, { status: 404 });
    if (data.status === "failed") return Response.json({ status: "failed" });
    if (data.status !== "done" && data.status !== "processing") return Response.json({ status: "processing" });
    const transcript = (data.transcript ?? []).flatMap((t) => (t.message?.trim() ? [{ role: String(t.role), message: t.message.trim() }] : []));
    if (!transcript.length) return Response.json({ status: data.status === "done" ? "unclear" : "processing" });
    const wishes = await readWishes(transcript, current);
    return Response.json(wishes ? { status: "done", wishes } : { status: "unclear" });
  } catch (err) {
    console.error("[demo/plan]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Couldn't write up the plan." }, { status: 502 });
  }
}
