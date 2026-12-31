// A signed link to the demo briefing agent. The agent only accepts signed links, so its daily
// limit can't be skipped, and the API key never leaves the server.

import { berlinToday } from "@/lib/dates";
import { DEMO_AGENT_ID } from "@/lib/demo-briefing";
import { requireEnv } from "@/lib/proof/config";

export async function POST() {
  try {
    requireEnv(["ELEVENLABS_API_KEY", "ANTHROPIC_API_KEY"]);
    const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(DEMO_AGENT_ID)}`, {
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { signed_url?: string };
    if (!res.ok || !data.signed_url) throw new Error(`ElevenLabs said ${res.status}`);
    const today = new Date(`${berlinToday()}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return Response.json({ signedUrl: data.signed_url, today });
  } catch (err) {
    console.error("[demo/session]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Doch can't talk right now." }, { status: 502 });
  }
}
