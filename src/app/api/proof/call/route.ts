// Proof 1: place a call through Twilio, answered by Doch DE, with live transcription.
//
// 1. Ask ElevenLabs to register the call. It returns TwiML that connects the call to Doch DE.
// 2. Put Twilio's <Start><Transcription> in front, so every line is also sent to our callback.
// 3. Ask Twilio to place the call from the verified caller ID with that TwiML.

import { publish, reset } from "@/lib/proof/captions";
import { callbackToken, isGermanNumber, publicBaseUrl, requireEnv } from "@/lib/proof/config";
import { translator } from "@/lib/proof/translate";
import { saveAgentTwiml } from "@/lib/proof/pending";

type Body = {
  to?: string;
  userName?: string;
  businessName?: string;
  relationship?: string;
  callGoal?: string;
};

function xmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function POST(request: Request) {
  try {
    requireEnv([
      "ELEVENLABS_API_KEY",
      "ELEVENLABS_AGENT_ID_CALL",
      "TWILIO_ACCOUNT_SID",
      "TWILIO_API_KEY_SID",
      "TWILIO_API_KEY_SECRET",
      "TWILIO_CALLER_ID",
    ]);
    const base = publicBaseUrl();
    const token = callbackToken();

    const body = (await request.json()) as Body;
    const to = (body.to ?? "").replace(/[\s()-]/g, "");
    if (!isGermanNumber(to)) {
      return Response.json(
        { error: "Use a German number in +49 format, e.g. +4915112345678." },
        { status: 400 },
      );
    }

    const from = process.env.TWILIO_CALLER_ID!;
    const dynamicVariables = {
      user_name: body.userName || "Akber Ahmed",
      business_name: body.businessName || "der Hausverwaltung Muster",
      // "keine" tells the prompt this is a first contact.
      relationship: body.relationship?.trim() || "keine",
      call_goal: body.callGoal || "Einen Termin für eine Wasserhahn-Reparatur vereinbaren.",
      cleared_details: "Name",
      available_times: "Montag bis Freitag, 9 bis 17 Uhr",
      proxy_reason: "Er spricht noch nicht gut genug Deutsch für Telefonate.",
    };

    // 1. ElevenLabs register call
    const reg = await fetch("https://api.elevenlabs.io/v1/convai/twilio/register-call", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "xi-api-key": process.env.ELEVENLABS_API_KEY!,
      },
      body: JSON.stringify({
        agent_id: process.env.ELEVENLABS_AGENT_ID_CALL,
        from_number: from,
        to_number: to,
        direction: "outbound",
        conversation_initiation_client_data: { dynamic_variables: dynamicVariables },
      }),
    });
    const regText = await reg.text();
    if (!reg.ok) {
      throw new Error(`ElevenLabs register call failed (${reg.status}): ${regText}`);
    }
    // The response is TwiML, sometimes wrapped as a JSON string.
    let agentTwiml = regText.trim();
    if (agentTwiml.startsWith('"')) agentTwiml = JSON.parse(agentTwiml) as string;
    if (!agentTwiml.includes("<Response")) {
      throw new Error(`ElevenLabs did not return TwiML: ${agentTwiml.slice(0, 200)}`);
    }

    // 2. Live transcription in front of the agent
    // On a call we place, inbound_track is the business, outbound_track is Doch.
    const transcriptionUrl = `${base}/api/proof/transcription?token=${encodeURIComponent(token)}`;
    const transcription =
      `<Start><Transcription` +
      ` name="doch-captions"` +
      ` statusCallbackUrl="${xmlAttr(transcriptionUrl)}"` +
      ` languageCode="de-DE"` +
      ` track="both_tracks"` +
      ` inboundTrackLabel="business"` +
      ` outboundTrackLabel="doch"` +
      ` transcriptionEngine="deepgram"` +
      ` speechModel="nova-3"` +
      ` partialResults="true"` +
      ` hints="Hausverwaltung, Praxis, Termin, Rechnung"` +
      ` /></Start>`;
    // Let the business finish its greeting before Doch speaks.
    // <Gather> listens until they stop talking (or 5 s of nothing), then Twilio asks
    // /api/proof/connect for the next step, which hands the call to Doch DE.
    // The AI disclosure stays in the agent's First message field, guaranteed word for word.
    const key = saveAgentTwiml(agentTwiml);
    const connectUrl = `${base}/api/proof/connect?token=${encodeURIComponent(token)}&key=${key}`;
    const twiml =
      `<?xml version="1.0" encoding="UTF-8"?><Response>` +
      transcription +
      `<Gather input="speech" language="de-DE" speechTimeout="auto" timeout="5"` +
      ` actionOnEmptyResult="true" action="${xmlAttr(connectUrl)}" method="POST"/>` +
      `<Redirect method="POST">${xmlAttr(connectUrl)}</Redirect>` +
      `</Response>`;

    // 3. Twilio places the call
    const sid = process.env.TWILIO_ACCOUNT_SID!;
    const auth = Buffer.from(
      `${process.env.TWILIO_API_KEY_SID}:${process.env.TWILIO_API_KEY_SECRET}`,
    ).toString("base64");
    const form = new URLSearchParams({
      To: to,
      From: from,
      Twiml: twiml,
      TimeLimit: "420",
      StatusCallback: `${base}/api/proof/status?token=${encodeURIComponent(token)}`,
    });
    for (const e of ["initiated", "ringing", "answered", "completed"]) {
      form.append("StatusCallbackEvent", e);
    }
    const call = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form,
    });
    const callData = (await call.json()) as { sid?: string; message?: string; code?: number };
    if (!call.ok) {
      throw new Error(`Twilio call failed (${call.status}, code ${callData.code}): ${callData.message}`);
    }

    reset();
    publish({ type: "status", status: `Calling ${to}…`, at: new Date().toISOString() });
    publish({
      type: "status",
      status: `Translation: ${translator() === "none" ? "off (no key set)" : translator()}`,
      at: new Date().toISOString(),
    });
    return Response.json({ callSid: callData.sid });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[proof/call]", message);
    publish({ type: "error", message, at: new Date().toISOString() });
    return Response.json({ error: message }, { status: 500 });
  }
}
