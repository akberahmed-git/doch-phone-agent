// Gives the browser what it needs to talk to Doch EN, so the API key never leaves the server.
// First choice: a signed WebSocket link, then a WebRTC token. If ElevenLabs is slow to give
// either (as during their outage on 13 Oct, when requests with our key hung), the browser
// connects to the agent directly by its ID. That only works while the agent is public:
// switch on authentication in ElevenLabs before going live, and this last step stops working.

import { requireEnv } from "@/lib/proof/config";

const SIGNED_URL_TIMEOUT_MS = 8_000;
const TOKEN_TIMEOUT_MS = 8_000;

async function ask<T>(path: string, timeoutMs: number): Promise<T> {
  const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversation/${path}?agent_id=${encodeURIComponent(process.env.ELEVENLABS_AGENT_ID_BRIEFING!)}`, {
    headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY! },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as T & { detail?: unknown };
  if (!res.ok) throw new Error(`ElevenLabs said ${res.status}: ${JSON.stringify(data.detail ?? data).slice(0, 200)}`);
  return data;
}

export async function GET() {
  try {
    requireEnv(["ELEVENLABS_API_KEY", "ELEVENLABS_AGENT_ID_BRIEFING"]);
  } catch {
    return Response.json({ error: "Doch isn't set up on this server yet." }, { status: 500 });
  }

  const started = Date.now();
  try {
    const data = await ask<{ signed_url?: string }>("get-signed-url", SIGNED_URL_TIMEOUT_MS);
    if (data.signed_url) {
      console.log(`[briefing/session] WebSocket link in ${Date.now() - started} ms`);
      return Response.json({ signedUrl: data.signed_url });
    }
  } catch (err) {
    console.error("[briefing/session] WebSocket link failed, trying WebRTC:", err instanceof Error ? err.message : err);
  }

  try {
    const data = await ask<{ token?: string }>("token", TOKEN_TIMEOUT_MS);
    if (data.token) {
      console.log(`[briefing/session] WebRTC token in ${Date.now() - started} ms`);
      return Response.json({ conversationToken: data.token });
    }
    throw new Error("No token in the reply.");
  } catch (err) {
    console.error("[briefing/session] WebRTC token failed, letting the browser connect directly:", err instanceof Error ? err.message : err);
    return Response.json({ agentId: process.env.ELEVENLABS_AGENT_ID_BRIEFING });
  }
}
