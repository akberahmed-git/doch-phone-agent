// The user tapped End call. If Doch is already talking to the business, it says a polite goodbye
// in its own voice first (public/audio/goodbye-de.mp3, made with `npm run goodbye:make`), then hangs up.
// If the call is still ringing, it just stops it.
// The call ID is the long random ID only the caller's browser knows.

import { getCall } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { publicBaseUrl } from "@/lib/proof/config";
import { twilio } from "@/lib/twilio";

// Fallback if the recording is missing: Twilio's own German voice says the same line.
const LINE = "Entschuldigung, ich muss das Gespräch an dieser Stelle leider beenden. Vielen Dank und auf Wiederhören.";

async function goodbyeTwiml(): Promise<string> {
  const url = `${publicBaseUrl()}/audio/goodbye-de.mp3`;
  const hasRecording = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(2_000) })
    .then((r) => r.ok)
    .catch(() => false);
  const speak = hasRecording
    ? `<Play>${url}</Play>`
    : `<Say language="de-DE" voice="Polly.Vicki-Neural">${LINE}</Say>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${speak}<Hangup/></Response>`;
}

export async function POST(request: Request) {
  const { callId } = (await request.json().catch(() => ({}))) as { callId?: string };
  const call = await getCall(callId ?? "").catch(() => null);
  if (!call?.call_sid) return Response.json({ error: "This call isn't running any more." }, { status: 404 });

  const path = `/Calls/${encodeURIComponent(call.call_sid)}.json`;
  const talking = Boolean(call.connected_at);

  if (talking) {
    await publishSafe(call.id, { type: "status", status: "You ended the call. Doch is saying goodbye", at: new Date().toISOString() });
    // Replacing the call's instructions ends the conversation with Doch DE and plays the goodbye.
    const res = await twilio(path, new URLSearchParams({ Twiml: await goodbyeTwiml() }));
    if (res.ok) return Response.json({ ok: true, goodbye: true });
    console.error("[proof/hangup] goodbye failed, hanging up:", res.data.code, res.data.message);
  } else {
    await publishSafe(call.id, { type: "status", status: "You ended the call", at: new Date().toISOString() });
  }

  // "completed" hangs up a call in progress; "canceled" stops one that's still ringing.
  let res = await twilio(path, new URLSearchParams({ Status: "completed" }));
  if (!res.ok) res = await twilio(path, new URLSearchParams({ Status: "canceled" }));
  if (!res.ok) {
    console.error("[proof/hangup] Twilio said", res.data.code, res.data.message);
    return Response.json({ error: "Couldn't end the call. Try again." }, { status: 502 });
  }
  // Twilio's status callback then reports "Call ended", which closes the live screen as usual.
  return Response.json({ ok: true, goodbye: false });
}
