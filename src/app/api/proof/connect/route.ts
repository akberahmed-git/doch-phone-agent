// Proof 1: Twilio calls this once the business has finished its greeting
// (or after 3 s of silence). We now know what they said, so we decide whether Doch
// needs to check it reached the right business, then hand the call to Doch DE.

import { greetingNamesBusiness, registerCall } from "@/lib/proof/agent";
import { takeCallForConnect } from "@/lib/proof/calls";
import { publishSafe } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";

const xml = (body: string) =>
  new Response(body, { headers: { "content-type": "text/xml" } });

const HANGUP = `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;

// Warm-up ping, sent by /api/proof/call while the phone is still ringing,
// so this function isn't starting cold at the moment the business picks up.
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(null, { status: 204 });
}

export async function POST(request: Request) {
  const startedAt = Date.now();
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const greeting = String(form.get("SpeechResult") ?? "").trim();
  const call = await takeCallForConnect(url.searchParams.get("call") ?? "");
  if (!call) return xml(HANGUP); // stale or repeated request

  const businessName = call.variables.business_name ?? "";
  const named = greeting !== "" && greetingNamesBusiness(greeting, businessName);
  // Doch asks this right after the consent question, unless they already said who they are.
  // Since v0.14 it lives in the system prompt, not the First message (one question per turn).
  const businessCheck = named ? "(nicht nötig)" : `Bin ich hier richtig bei ${businessName}?`;

  // Every millisecond here is silence on the line, so the caption status is written
  // alongside the ElevenLabs request instead of before it.
  const statusWrite = publishSafe(call.id, {
    type: "status",
    status: greeting
      ? `Greeting heard: "${greeting}" (${named ? "names the business, no check" : "Doch will check the business"})`
      : "No greeting heard, Doch starts and checks the business",
    at: new Date().toISOString(),
  });

  try {
    const registerStart = Date.now();
    const twiml = await registerCall({
      from: call.from_number,
      to: call.to_number,
      // call_id lets the ask_user tool tell us which call (and whose screen) a question is for.
      variables: { ...call.variables, call_id: call.id, greeting: greeting || "(nichts)", business_check: businessCheck },
    });
    const registerMs = Date.now() - registerStart;
    await statusWrite;
    // Timing for the speed check: how long our side kept the line silent after the greeting.
    await publishSafe(call.id, {
      type: "status",
      status: `Handed to Doch: ${Date.now() - startedAt} ms on our side (ElevenLabs register ${registerMs} ms)`,
      at: new Date().toISOString(),
    });
    return xml(twiml);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/connect]", message);
    await publishSafe(call.id, { type: "error", message, at: new Date().toISOString() });
    return xml(HANGUP);
  }
}
