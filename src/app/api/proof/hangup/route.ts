// The user tapped End call. If Doch is already talking to the business, it says a polite goodbye
// (in English if the call switched to English, otherwise German in its own voice) (public/audio/goodbye-de.mp3, made with `npm run goodbye:make`), then hangs up.
// If the call is still ringing, it just stops it.
// The call ID is the long random ID only the caller's browser knows.

import { check, db } from "@/lib/db";
import { getCall } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { publicBaseUrl } from "@/lib/proof/config";
import { twilio } from "@/lib/twilio";

// Fallback if the recording is missing: Twilio's own German voice says the same line.
const LINE = "Entschuldigung, ich muss das Gespräch an dieser Stelle leider beenden. Vielen Dank und auf Wiederhören.";

const LINE_EN = "Sorry, I have to end the call here. Thank you so much, and goodbye.";

// True if Doch's last finished lines were English, i.e. the business asked to switch.
async function callIsInEnglish(callId: string): Promise<boolean> {
  try {
    const rows = check(
      await db().from("call_events").select("event").eq("call_id", callId).order("id", { ascending: false }).limit(60),
      "read last lines",
    ) as Array<{ event: { type?: string; speaker?: string; final?: boolean; german?: string } }>;
    const doch = rows
      .map((r) => r.event)
      .filter((e) => e.type === "line" && e.speaker === "doch" && e.final && e.german)
      .slice(0, 2)
      .map((e) => ` ${e.german!.toLowerCase()} `);
    if (doch.length === 0) return false;
    const english = / (the|you|your|and|is|i'll|i'm|thank|thanks|please|moment|would|that|with) /;
    const german = / (der|die|das|und|ist|sie|ihnen|bitte|ich|nicht|vielen|einen) /;
    return doch.every((t) => english.test(t) && !german.test(t));
  } catch {
    return false; // when unsure, German
  }
}

async function goodbyeTwiml(english: boolean): Promise<string> {
  if (english) {
    return `<?xml version="1.0" encoding="UTF-8"?><Response><Say language="en-GB" voice="Polly.Amy-Neural">${LINE_EN}</Say><Hangup/></Response>`;
  }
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
    const res = await twilio(path, new URLSearchParams({ Twiml: await goodbyeTwiml(await callIsInEnglish(call.id)) }));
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
