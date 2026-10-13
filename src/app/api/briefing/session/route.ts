// Gives the browser a short-lived link to talk to Doch EN, so the API key never leaves the server.

import { requireEnv } from "@/lib/proof/config";

export async function GET() {
  try {
    requireEnv(["ELEVENLABS_API_KEY", "ELEVENLABS_AGENT_ID_BRIEFING"]);
    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID_BRIEFING!)}`,
      { headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! }, cache: "no-store" },
    );
    const data = (await res.json().catch(() => ({}))) as { signed_url?: string; detail?: unknown };
    if (!res.ok || !data.signed_url) {
      console.error("[briefing/session] ElevenLabs said", res.status, JSON.stringify(data.detail ?? data));
      return Response.json({ error: "Couldn't connect to Doch. Try again in a moment." }, { status: 502 });
    }
    return Response.json({ signedUrl: data.signed_url });
  } catch (err) {
    console.error("[briefing/session]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Doch isn't set up on this server yet." }, { status: 500 });
  }
}
