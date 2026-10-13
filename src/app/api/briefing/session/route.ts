// Gives the browser what it needs to talk to Doch EN, so the API key never leaves the server.
// First choice: a signed WebSocket link. If ElevenLabs is slow to make one (as during their
// outage on 13 Oct), fall back to a WebRTC token, which comes from a different endpoint.

import { requireEnv } from "@/lib/proof/config";

const SIGNED_URL_TIMEOUT_MS = 10_000;
const TOKEN_TIMEOUT_MS = 30_000;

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
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    console.error("[briefing/session] WebRTC token failed:", err instanceof Error ? err.message : err);
    return Response.json(
      { error: timedOut ? "ElevenLabs isn't answering right now. Try again in a few minutes." : "Couldn't connect to Doch. Try again in a moment." },
      { status: timedOut ? 504 : 502 },
    );
  }
}
