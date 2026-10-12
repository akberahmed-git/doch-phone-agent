// Proof 1: called by Twilio once the business has finished its greeting
// (or after 5 s of silence). Hands the call over to Doch DE.

import { publish } from "@/lib/proof/captions";
import { callbackToken } from "@/lib/proof/config";
import { takeAgentTwiml } from "@/lib/proof/pending";

const xml = (body: string) =>
  new Response(body, { headers: { "content-type": "text/xml" } });

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("token") !== callbackToken()) {
    return new Response("Forbidden", { status: 403 });
  }

  const form = await request.formData();
  const heard = String(form.get("SpeechResult") ?? "").trim();
  publish({
    type: "status",
    status: heard ? `Greeting heard: "${heard}", connecting Doch` : "No greeting heard, connecting Doch",
    at: new Date().toISOString(),
  });

  const twiml = takeAgentTwiml(url.searchParams.get("key") ?? "");
  if (!twiml) {
    // Gather and Redirect can both fire; the second one, or a stale call, just ends quietly.
    return xml(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`);
  }
  return xml(twiml);
}
