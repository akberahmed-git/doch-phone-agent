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

export async function POST(request: Request) {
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
  // Appended to the First message. Empty when they already said who they are.
  const businessCheck = named ? "" : ` Bin ich hier richtig bei ${businessName}?`;

  const at = new Date().toISOString();
  await publishSafe(call.id, {
    type: "status",
    status: greeting
      ? `Greeting heard: "${greeting}" (${named ? "names the business, no check" : "Doch will check the business"})`
      : "No greeting heard, Doch starts and checks the business",
    at,
  });

  try {
    const twiml = await registerCall({
      from: call.from_number,
      to: call.to_number,
      // call_id lets the ask_user tool tell us which call (and whose screen) a question is for.
      variables: { ...call.variables, call_id: call.id, greeting: greeting || "(nichts)", business_check: businessCheck },
    });
    return xml(twiml);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/connect]", message);
    await publishSafe(call.id, { type: "error", message, at: new Date().toISOString() });
    return xml(HANGUP);
  }
}
